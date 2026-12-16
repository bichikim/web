use super::resources::{Target, color_target};
use serde::Deserialize;

const MAX_REGIONS: usize = 16;
const ROW_MASK_COUNT: usize = 32;
const REGION_LENGTH: usize = MAX_REGIONS * 16;
const PARAMETER_LENGTH: usize = 8 + REGION_LENGTH + ROW_MASK_COUNT;
const REDUCTION: u32 = 4;

/// Coordinates and corner radii are relative to the display width, including on the vertical axis.
#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackdropRegion {
    bounds: [f32; 4],
    clip: [f32; 4],
    radii: [f32; 4],
    fade_end: f32,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq)]
pub struct BackdropBlurLayout {
    radius: f32,
    regions: Vec<BackdropRegion>,
}

impl BackdropBlurLayout {
    pub(crate) fn valid(&self) -> bool {
        (0.0..=0.25).contains(&self.radius)
            && self.regions.len() <= MAX_REGIONS
            && self.regions.iter().all(|region| {
                region
                    .bounds
                    .iter()
                    .chain(&region.clip)
                    .all(|v| v.is_finite())
                    && region.radii.iter().all(|v| v.is_finite() && *v >= 0.)
                    && region.fade_end.is_finite()
            })
    }

    pub(super) fn active(&self) -> bool {
        self.radius > 0. && !self.regions.is_empty()
    }

    fn uniforms(&self, size: [u32; 2]) -> [f32; PARAMETER_LENGTH] {
        let mut data = [0.; PARAMETER_LENGTH];
        let [width, height] = size.map(|axis| axis as f32);
        data[..4].copy_from_slice(&[width, height, self.radius, ROW_MASK_COUNT as f32]);
        let rows_per_pixel = ROW_MASK_COUNT as f32 / height;
        let rows_per_unit = width * rows_per_pixel;
        let (regions, row_masks) = data[8..].split_at_mut(REGION_LENGTH);
        let mut union = self.regions[0].clip;
        for (index, (region, row)) in self
            .regions
            .iter()
            .zip(regions.chunks_exact_mut(16))
            .enumerate()
        {
            row[..4].copy_from_slice(&region.bounds);
            row[4..8].copy_from_slice(&region.clip);
            row[8..12].copy_from_slice(&region.radii);
            row[12] = region.fade_end;
            // Each covered row keeps a bit for this region. Sixteen bits are exact in f32.
            let first = (region.clip[1] * rows_per_unit - rows_per_pixel).floor() as usize;
            let end = (region.clip[3] * rows_per_unit + rows_per_pixel).ceil() as usize;
            for mask in row_masks.iter_mut().take(end).skip(first) {
                *mask += (1u32 << index) as f32;
            }
            union[0] = union[0].min(region.clip[0]);
            union[1] = union[1].min(region.clip[1]);
            union[2] = union[2].max(region.clip[2]);
            union[3] = union[3].max(region.clip[3]);
        }
        data[4..8].copy_from_slice(&union);
        data
    }
}

pub(super) struct BackdropBlur {
    downsample: wgpu::RenderPipeline,
    composite: wgpu::RenderPipeline,
    parameters: wgpu::BindGroup,
    buffer: wgpu::Buffer,
    reduced: Option<Target>,
    uploaded_size: Option<[u32; 2]>,
}

fn pipeline(
    device: &wgpu::Device,
    shader: &wgpu::ShaderModule,
    entry: &str,
    format: wgpu::TextureFormat,
    bindings: &[Option<&wgpu::BindGroupLayout>],
) -> wgpu::RenderPipeline {
    let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("Puppet backdrop blur"),
        bind_group_layouts: bindings,
        immediate_size: 0,
    });
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(entry),
        layout: Some(&layout),
        vertex: wgpu::VertexState {
            module: shader,
            entry_point: Some("full_screen"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState {
            module: shader,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: None,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

impl BackdropBlur {
    pub(super) fn new(
        device: &wgpu::Device,
        texture_layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) -> Self {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Puppet backdrop blur"),
            source: wgpu::ShaderSource::Wgsl(include_str!("backdrop_blur.wgsl").into()),
        });
        let uniforms = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("Puppet backdrop regions"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Puppet backdrop regions"),
            size: (PARAMETER_LENGTH * size_of::<f32>()) as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let parameters = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Puppet backdrop regions"),
            layout: &uniforms,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: buffer.as_entire_binding(),
            }],
        });
        Self {
            downsample: pipeline(
                device,
                &shader,
                "downsample",
                format,
                &[Some(texture_layout), Some(&uniforms)],
            ),
            composite: pipeline(
                device,
                &shader,
                "composite",
                format,
                &[Some(texture_layout), Some(&uniforms), Some(texture_layout)],
            ),
            parameters,
            buffer,
            reduced: None,
            uploaded_size: None,
        }
    }

    pub(super) fn invalidate_layout(&mut self) {
        self.uploaded_size = None;
    }

    pub(super) fn render(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        scene: &Target,
        surface: &wgpu::TextureView,
        texture_layout: &wgpu::BindGroupLayout,
        sampler: &wgpu::Sampler,
        format: wgpu::TextureFormat,
        layout: &BackdropBlurLayout,
    ) {
        let size = [scene.width, scene.height];
        if self.uploaded_size != Some(size) {
            queue.write_buffer(
                &self.buffer,
                0,
                bytemuck::cast_slice(&layout.uniforms(size)),
            );
            self.uploaded_size = Some(size);
        }
        let size = size.map(|axis| axis.div_ceil(REDUCTION));
        if self
            .reduced
            .as_ref()
            .is_none_or(|target| [target.width, target.height] != size)
        {
            self.reduced = Some(color_target(
                device,
                (texture_layout, sampler),
                size,
                format,
                1,
                1,
            ));
        }
        let reduced = self.reduced.as_ref().unwrap();
        for (pipeline, target, soft) in [
            (&self.downsample, &reduced.view, None),
            (&self.composite, surface, Some(&reduced.group)),
        ] {
            let attachments = [Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })];
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &attachments,
                ..Default::default()
            });
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &scene.group, &[]);
            pass.set_bind_group(1, &self.parameters, &[]);
            if let Some(soft) = soft {
                pass.set_bind_group(2, soft, &[]);
            }
            pass.draw(0..3, 0..1);
        }
    }
}
