//! GPU texture targets, bindings and pipeline descriptors.

use super::{FORMAT, Renderer, cull::CullTriangles, scene::Part};
use std::num::NonZeroU64;
use wgpu::util::DeviceExt;

pub(super) struct Target {
    pub(super) width: u32,
    pub(super) height: u32,
    pub(super) _texture: wgpu::Texture,
    pub(super) view: wgpu::TextureView,
    pub(super) group: wgpu::BindGroup,
    pub(super) multisampled: Option<wgpu::TextureView>,
}
pub(super) fn texture_layout(device: &wgpu::Device) -> wgpu::BindGroupLayout {
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("sampled texture"),
        entries: &[
            wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            },
            wgpu::BindGroupLayoutEntry {
                binding: 1,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                count: None,
            },
        ],
    })
}
pub(super) fn group(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    view: &wgpu::TextureView,
    sampler: &wgpu::Sampler,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("texture binding"),
        layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(view),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::Sampler(sampler),
            },
        ],
    })
}
pub(super) fn target(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    sampler: &wgpu::Sampler,
    width: u32,
    height: u32,
    mips: u32,
    samples: u32,
) -> Target {
    color_target(
        device,
        (layout, sampler),
        [width, height],
        FORMAT,
        mips,
        samples,
    )
}

pub(super) fn color_target(
    device: &wgpu::Device,
    (layout, sampler): (&wgpu::BindGroupLayout, &wgpu::Sampler),
    [width, height]: [u32; 2],
    format: wgpu::TextureFormat,
    mips: u32,
    samples: u32,
) -> Target {
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("GPU-only color target"),
        size: wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        },
        mip_level_count: mips,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    let view = texture.create_view(&Default::default());
    let binding = group(device, layout, &view, sampler);
    Target {
        width,
        height,
        multisampled: multisampled_target(device, format, width, height, samples),
        _texture: texture,
        view,
        group: binding,
    }
}

pub(super) fn multisampled_target(
    device: &wgpu::Device,
    format: wgpu::TextureFormat,
    width: u32,
    height: u32,
    samples: u32,
) -> Option<wgpu::TextureView> {
    (samples > 1).then(|| {
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("multisampled color"),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: samples,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        texture.create_view(&Default::default())
    })
}
pub(super) fn pipeline(
    device: &wgpu::Device,
    shader: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    format: wgpu::TextureFormat,
    blend: Option<wgpu::BlendState>,
    mesh: bool,
    samples: u32,
) -> wgpu::RenderPipeline {
    let position = [wgpu::VertexAttribute {
        format: wgpu::VertexFormat::Float32x2,
        offset: 0,
        shader_location: 0,
    }];
    let uv = [wgpu::VertexAttribute {
        format: wgpu::VertexFormat::Float32x2,
        offset: 0,
        shader_location: 1,
    }];
    let buffers = [
        wgpu::VertexBufferLayout {
            array_stride: 8,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &position,
        },
        wgpu::VertexBufferLayout {
            array_stride: 8,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &uv,
        },
    ];
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("character GPU pipeline"),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module: shader,
            entry_point: Some("vertex"),
            compilation_options: Default::default(),
            buffers: if mesh { &buffers } else { &[] },
        },
        primitive: Default::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState {
            count: samples,
            ..Default::default()
        },
        fragment: Some(wgpu::FragmentState {
            module: shader,
            entry_point: Some("fragment"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

pub(super) struct Pipelines {
    pub(super) normal: wgpu::RenderPipeline,
    pub(super) multiply: wgpu::RenderPipeline,
    pub(super) mask_pipeline: Option<wgpu::RenderPipeline>,
    pub(super) mipmap: wgpu::RenderPipeline,
    pub(super) surface_blit: Option<wgpu::RenderPipeline>,
    pub(super) uniform_layout: wgpu::BindGroupLayout,
    pub(super) texture_layout: wgpu::BindGroupLayout,
    pub(super) sampler: wgpu::Sampler,
}

impl Pipelines {
    pub(super) fn new(
        device: &wgpu::Device,
        config: &wgpu::SurfaceConfiguration,
        samples: u32,
        alpha_capture: bool,
    ) -> Self {
        let sampled = texture_layout(device);
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("linear mipmaps"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });
        let uniform_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("per draw uniforms"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: true,
                    min_binding_size: NonZeroU64::new(96),
                },
                count: None,
            }],
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &[Some(&uniform_layout), Some(&sampled), Some(&sampled)],
            immediate_size: 0,
        });
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Poffo mesh and alpha masks"),
            source: wgpu::ShaderSource::Wgsl(include_str!("../part.wgsl").into()),
        });
        let normal = pipeline(
            device,
            &shader,
            &layout,
            config.format,
            Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
            true,
            samples,
        );
        let mask_pipeline = (config.format != FORMAT).then(|| {
            pipeline(
                device,
                &shader,
                &layout,
                FORMAT,
                Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                true,
                samples,
            )
        });
        let multiply = pipeline(
            device,
            &shader,
            &layout,
            config.format,
            Some(wgpu::BlendState {
                color: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::Dst,
                    dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha,
                    operation: wgpu::BlendOperation::Add,
                },
                alpha: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::Zero,
                    dst_factor: wgpu::BlendFactor::One,
                    operation: wgpu::BlendOperation::Add,
                },
            }),
            true,
            samples,
        );
        let blit_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("GPU texture presentation"),
            source: wgpu::ShaderSource::Wgsl(include_str!("../blit.wgsl").into()),
        });
        let blit_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &[Some(&sampled)],
            immediate_size: 0,
        });
        let mipmap = pipeline(device, &blit_shader, &blit_layout, FORMAT, None, false, 1);
        let surface_blit = (alpha_capture
            && !config.usage.contains(wgpu::TextureUsages::TEXTURE_BINDING))
        .then(|| {
            pipeline(
                device,
                &blit_shader,
                &blit_layout,
                config.format,
                None,
                false,
                1,
            )
        });
        Self {
            normal,
            multiply,
            mask_pipeline,
            mipmap,
            surface_blit,
            uniform_layout,
            texture_layout: sampled,
            sampler,
        }
    }
}

pub(super) fn draw_uniforms(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    capacity: usize,
) -> (wgpu::Buffer, wgpu::BindGroup) {
    let uniform = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("packed draw data"),
        size: capacity as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let uniform_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout,
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                buffer: &uniform,
                offset: 0,
                size: NonZeroU64::new(96),
            }),
        }],
    });
    (uniform, uniform_group)
}

pub(super) struct GeometryBuffers {
    pub(super) positions: wgpu::Buffer,
    pub(super) uvs: wgpu::Buffer,
    pub(super) indices: wgpu::Buffer,
    pub(super) mask_indices: wgpu::Buffer,
    pub(super) cull: Option<CullTriangles>,
}

impl GeometryBuffers {
    pub(super) fn new(
        device: &wgpu::Device,
        parts: &[Part],
        rest: &[f32],
        uvs: &[f32],
        indices: &[u32],
    ) -> Self {
        let positions = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("deformed positions"),
            contents: bytemuck::cast_slice(rest),
            usage: wgpu::BufferUsages::VERTEX
                | wgpu::BufferUsages::COPY_DST
                | wgpu::BufferUsages::COPY_SRC
                | wgpu::BufferUsages::STORAGE,
        });
        let uv_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("static UVs"),
            contents: bytemuck::cast_slice(uvs),
            usage: wgpu::BufferUsages::VERTEX,
        });
        let cull = CullTriangles::new(device, parts, indices, rest);
        let index_storage = if cull.is_some() {
            wgpu::BufferUsages::STORAGE
        } else {
            wgpu::BufferUsages::empty()
        };
        let index_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("triangle indices"),
            contents: bytemuck::cast_slice(indices),
            usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST | index_storage,
        });
        let mask_indices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("mask triangle indices"),
            contents: bytemuck::cast_slice(indices),
            usage: wgpu::BufferUsages::INDEX,
        });
        Self {
            positions,
            uvs: uv_buffer,
            indices: index_buffer,
            mask_indices,
            cull,
        }
    }
}

impl Renderer {
    #[cfg(target_arch = "wasm32")]
    pub fn upload(&mut self, image: web_sys::ImageBitmap) {
        let width = image.width();
        let height = image.height();
        let texture = self.texture_target(width, height);
        self.queue.copy_external_image_to_texture(
            &wgpu::CopyExternalImageSourceInfo {
                source: wgpu::ExternalImageSource::ImageBitmap(image),
                origin: wgpu::Origin2d::ZERO,
                flip_y: false,
            },
            wgpu::CopyExternalImageDestInfo {
                texture: &texture._texture,
                mip_level: 0,
                origin: Default::default(),
                aspect: wgpu::TextureAspect::All,
                color_space: wgpu::PredefinedColorSpace::Srgb,
                premultiplied_alpha: true,
            },
            wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
        );
        self.upload_mipmaps(texture, width, height);
    }

    #[cfg(any(target_os = "macos", target_os = "android", windows))]
    pub(crate) fn upload_rgba(
        &mut self,
        width: u32,
        height: u32,
        rgba: &[u8],
    ) -> Result<(), String> {
        if width == 0
            || height == 0
            || width.max(height) > self.device.limits().max_texture_dimension_2d
            || rgba.len() as u64 != u64::from(width) * u64::from(height) * 4
        {
            return Err("Invalid native texture dimensions".into());
        }
        let texture = self.texture_target(width, height);
        self.queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &texture._texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            rgba,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(width * 4),
                rows_per_image: Some(height),
            },
            wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
        );
        self.upload_mipmaps(texture, width, height);
        Ok(())
    }

    fn texture_target(&self, width: u32, height: u32) -> Target {
        let levels = width.max(height).ilog2() + 1;
        target(
            &self.device,
            &self.texture_layout,
            &self.sampler,
            width,
            height,
            levels,
            1,
        )
    }

    fn upload_mipmaps(&mut self, texture: Target, width: u32, height: u32) {
        let levels = width.max(height).ilog2() + 1;
        let mut encoder = self.device.create_command_encoder(&Default::default());
        for level in 1..levels {
            let source = texture._texture.create_view(&wgpu::TextureViewDescriptor {
                base_mip_level: level - 1,
                mip_level_count: Some(1),
                ..Default::default()
            });
            let destination = texture._texture.create_view(&wgpu::TextureViewDescriptor {
                base_mip_level: level,
                mip_level_count: Some(1),
                ..Default::default()
            });
            let binding = group(&self.device, &self.texture_layout, &source, &self.sampler);
            let attachments = [Some(wgpu::RenderPassColorAttachment {
                view: &destination,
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
            pass.set_pipeline(&self.mipmap);
            pass.set_bind_group(0, &binding, &[]);
            pass.draw(0..3, 0..1);
        }
        self.queue.submit([encoder.finish()]);
        self.textures.push(texture);
    }
}
