use wgpu::util::{DeviceExt, TextureDataOrder};

pub(crate) struct Backdrop {
    pipeline: wgpu::RenderPipeline,
    colors: wgpu::BindGroup,
}

fn pipeline(
    device: &wgpu::Device,
    format: wgpu::TextureFormat,
    samples: u32,
    fragment: &str,
) -> wgpu::RenderPipeline {
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("Puppet backdrop"),
        source: wgpu::ShaderSource::Wgsl(include_str!("backdrop.wgsl").into()),
    });
    let behind = wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::OneMinusDstAlpha,
        dst_factor: wgpu::BlendFactor::One,
        operation: wgpu::BlendOperation::Add,
    };
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("Puppet backdrop"),
        layout: None,
        vertex: wgpu::VertexState {
            module: &shader,
            entry_point: Some("vertex"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        primitive: Default::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState {
            count: samples,
            ..Default::default()
        },
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: Some(fragment),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: Some(wgpu::BlendState {
                    color: behind,
                    alpha: behind,
                }),
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

impl Backdrop {
    pub(crate) fn new(
        device: &wgpu::Device,
        format: wgpu::TextureFormat,
        samples: u32,
        colors: [[f32; 4]; 2],
    ) -> Self {
        let pipeline = pipeline(device, format, samples, "fragment");
        let buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("Puppet backdrop colors"),
            contents: bytemuck::cast_slice(&colors),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let colors = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Puppet backdrop colors"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: buffer.as_entire_binding(),
            }],
        });
        Self { pipeline, colors }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &self.colors, &[]);
        pass.draw(0..3, 0..1);
    }
}

pub(super) struct Picture {
    pipeline: wgpu::RenderPipeline,
    bindings: wgpu::BindGroup,
    crop: wgpu::Buffer,
    aspect: f32,
    position_x: f32,
    last_crop: Option<[f32; 4]>,
}

impl Picture {
    pub(super) fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        format: wgpu::TextureFormat,
        samples: u32,
        rgba: &image::RgbaImage,
        position_x: f32,
    ) -> Self {
        let (width, height) = rgba.dimensions();
        let texture = device.create_texture_with_data(
            queue,
            &wgpu::TextureDescriptor {
                label: Some("Puppet stage picture"),
                size: wgpu::Extent3d {
                    width,
                    height,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            },
            TextureDataOrder::LayerMajor,
            rgba.as_raw(),
        );
        let view = texture.create_view(&Default::default());
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("Puppet stage picture"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        let crop = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Puppet stage picture crop"),
            size: (4 * size_of::<f32>()) as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let pipeline = pipeline(device, format, samples, "picture");
        let bindings = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Puppet stage picture"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&view),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&sampler),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: crop.as_entire_binding(),
                },
            ],
        });
        Self {
            pipeline,
            bindings,
            crop,
            aspect: width as f32 / height as f32,
            position_x,
            last_crop: None,
        }
    }

    pub(super) fn prepare(
        &mut self,
        queue: &wgpu::Queue,
        viewport: [u32; 2],
        picture_view: Option<[f32; 3]>,
    ) {
        let [width, height] = viewport.map(|axis| axis as f32);
        let aspect = width / height;
        let [zoom, x, y] = picture_view.unwrap_or([1.0, 0.0, 0.0]);
        let zoom = zoom.max(1.0);
        let crop_axis = |cover_span: f32, anchor: f32, pan: f32| {
            let span = cover_span / zoom;
            // Expand around the stage center and keep the image inside its texture bounds.
            let start = (1.0 - cover_span) * anchor + (cover_span - span) * 0.5 - pan * span;
            (span, start.clamp(0.0, 1.0 - span))
        };
        let (scale_x, offset_x) = crop_axis((aspect / self.aspect).min(1.0), self.position_x, x);
        let (scale_y, offset_y) = crop_axis((self.aspect / aspect).min(1.0), 0.5, y);
        let crop = [scale_x, scale_y, offset_x, offset_y];
        if self.last_crop != Some(crop) {
            queue.write_buffer(&self.crop, 0, bytemuck::cast_slice(&crop));
            self.last_crop = Some(crop);
        }
    }

    pub(super) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &self.bindings, &[]);
        pass.draw(0..3, 0..1);
    }
}
