//! Renderer lifetime: device initialization, texture upload, camera and resize.

mod alpha;
mod atlas;
#[cfg(target_os = "android")]
mod backdrop;
#[cfg(target_os = "android")]
pub(crate) mod backdrop_blur;
mod batch;
mod cull;
mod frame;
mod resources;
mod scene;
mod surface;

use crate::upload::UploadCache;
use resources::{Target, multisampled_target, target};
use scene::{Mask, Metadata, Part, collect_mask};

use std::collections::{HashMap, HashSet};
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::{JsCast, JsValue};

const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const STRIDE: usize = 256;
pub struct Renderer {
    pub(crate) device: wgpu::Device,
    pub(crate) queue: wgpu::Queue,
    surface: wgpu::Surface<'static>,
    #[cfg(target_os = "android")]
    adapter: wgpu::Adapter,
    normal: wgpu::RenderPipeline,
    multiply: wgpu::RenderPipeline,
    mask_pipeline: Option<wgpu::RenderPipeline>,
    mipmap: wgpu::RenderPipeline,
    uniform: wgpu::Buffer,
    uniform_group: wgpu::BindGroup,
    texture_layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    pub(crate) positions: wgpu::Buffer,
    uvs: wgpu::Buffer,
    indices: wgpu::Buffer,
    mask_indices: wgpu::Buffer,
    rest: Vec<f32>,
    rest_indices: Vec<u32>,
    index_data: Vec<u32>,
    cull: Option<cull::CullTriangles>,
    uniform_data: Vec<u8>,
    pub(crate) position_upload: UploadCache,
    index_upload: UploadCache,
    uniform_upload: UploadCache,
    parts: Vec<Part>,
    masks: Vec<Mask>,
    mask_atlas: Option<atlas::MaskAtlas>,
    textures: Vec<Target>,
    empty: Target,
    multisampled_output: Option<wgpu::TextureView>,
    alpha_target: Option<Target>,
    surface_blit: Option<wgpu::RenderPipeline>,
    width: u32,
    height: u32,
    camera: [f32; 4],
    display: Vec<[f32; 13]>,
    #[cfg(target_arch = "wasm32")]
    adapter: String,
    draws: u32,
    mask_passes: u32,
    batches: u32,
    upload_bytes: usize,
    upload_calls: u32,
    config: wgpu::SurfaceConfiguration,
    samples: u32,
    alpha_sampler: Option<alpha::AlphaSampler>,
    alpha_size: Option<[u32; 2]>,
    alpha_readback: Option<wgpu::Buffer>,
    #[cfg(target_os = "android")]
    backdrop: Option<backdrop::Backdrop>,
    #[cfg(target_os = "android")]
    backdrop_picture: Option<backdrop::Picture>,
    #[cfg(target_os = "android")]
    backdrop_blur: Option<backdrop_blur::BackdropBlur>,
    #[cfg(target_os = "android")]
    backdrop_blur_layout: backdrop_blur::BackdropBlurLayout,
    #[cfg(target_os = "android")]
    pub(crate) android_clip_height: Option<u32>,
    #[cfg(target_os = "android")]
    pub(crate) picture_view: Option<[f32; 3]>,
    #[cfg(target_os = "android")]
    pub(crate) submitted_frames: u64,
}
impl Renderer {
    #[cfg(target_arch = "wasm32")]
    pub async fn new(
        canvas: JsValue,
        width: u32,
        height: u32,
        json: &str,
        samples: u32,
        alpha_capture: bool,
    ) -> Result<Self, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::BROWSER_WEBGPU,
            ..wgpu::InstanceDescriptor::new_without_display_handle()
        });
        let surface = instance
            .create_surface(
                if let Ok(offscreen) = canvas.clone().dyn_into::<web_sys::OffscreenCanvas>() {
                    wgpu::SurfaceTarget::OffscreenCanvas(offscreen)
                } else {
                    wgpu::SurfaceTarget::Canvas(canvas.dyn_into().map_err(|_| "Canvas type")?)
                },
            )
            .map_err(|e| e.to_string())?;
        Self::for_surface(
            instance,
            surface,
            width,
            height,
            json,
            samples,
            alpha_capture,
        )
        .await
    }

    pub(crate) async fn for_surface(
        instance: wgpu::Instance,
        surface: wgpu::Surface<'static>,
        width: u32,
        height: u32,
        json: &str,
        samples: u32,
        alpha_capture: bool,
    ) -> Result<Self, String> {
        let metadata: Metadata = serde_json::from_str(json).map_err(|e| e.to_string())?;
        for plan in &metadata.plans {
            let properties = &plan["properties"];
            if !matches!(
                properties["blendMode"].as_str(),
                Some("normal" | "multiply-compatible")
            ) || properties["alphaBlendMode"] != "over"
                || plan["layerIds"]
                    .as_array()
                    .is_some_and(|layers| !layers.is_empty())
            {
                return Err("Unsupported wgpu render properties".into());
            }
        }
        let surface::ConfiguredSurface {
            adapter,
            device,
            queue,
            config,
        } = surface::configure(&instance, &surface, [width, height], alpha_capture).await?;
        let info = adapter.get_info();
        let mask_atlas = (info.backend == wgpu::Backend::Metal).then(atlas::MaskAtlas::default);
        #[cfg(target_arch = "wasm32")]
        let adapter_info = format!("{:?}: {} ({:?})", info.backend, info.name, info.device_type);
        let resources::Pipelines {
            normal,
            multiply,
            mask_pipeline,
            mipmap,
            surface_blit,
            uniform_layout,
            texture_layout: sampled,
            sampler,
        } = resources::Pipelines::new(&device, &config, samples, alpha_capture);
        let ids: HashMap<_, _> = metadata
            .parts
            .iter()
            .enumerate()
            .map(|(index, part)| (part.id.clone(), index))
            .collect();
        let mut masks = vec![];
        let mut mask_cache = HashMap::new();
        let plan_by_id: HashMap<_, _> = metadata
            .plans
            .iter()
            .map(|plan| (plan["partId"].as_str().unwrap(), plan))
            .collect();
        let mut rest = vec![];
        let mut uvs: Vec<f32> = vec![];
        let mut indices = vec![];
        let mut parts = vec![];
        for mesh in &metadata.parts {
            let plan = plan_by_id[mesh.id.as_str()];
            let vertex_start = rest.len();
            let first = indices.len() as u32;
            let base = (vertex_start / 2) as u32;
            indices.extend(mesh.indices.iter().map(|index| index + base));
            parts.push(Part {
                indices: first..indices.len() as u32,
                texture: mesh.texture,
                mask: collect_mask(&plan["mask"], &ids, &mut mask_cache, &mut masks),
            });
            rest.extend(&mesh.vertices);
            uvs.extend(&mesh.uvs);
        }
        let capacity = metadata.parts.len() + masks.iter().map(|m| m.sources.len()).sum::<usize>();
        let (uniform, uniform_group) =
            resources::draw_uniforms(&device, &uniform_layout, (capacity + 1) * STRIDE);
        let resources::GeometryBuffers {
            positions,
            uvs: uv_buffer,
            indices: index_buffer,
            mask_indices,
            cull,
        } = resources::GeometryBuffers::new(&device, &parts, &rest, &uvs, &indices);
        let empty = target(&device, &sampled, &sampler, 1, 1, 1, 1);
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &empty._texture,
                mip_level: 0,
                origin: Default::default(),
                aspect: wgpu::TextureAspect::All,
            },
            &[0, 0, 0, 0],
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4),
                rows_per_image: Some(1),
            },
            wgpu::Extent3d {
                width: 1,
                height: 1,
                depth_or_array_layers: 1,
            },
        );
        let multisampled_output =
            multisampled_target(&device, config.format, width, height, samples);
        let scale =
            (width as f32 / metadata.viewport.width).min(height as f32 / metadata.viewport.height);
        let dx = (width as f32 - metadata.viewport.width * scale) * 0.5;
        let dy = (height as f32 - metadata.viewport.height * scale) * 0.5;
        let camera = [
            2. * scale / width as f32,
            -2. * scale / height as f32,
            2. * dx / width as f32 - 1.,
            1. - 2. * dy / height as f32,
        ];
        for mask in &mut masks {
            let mut seen = HashSet::new();
            mask.vertices = mask
                .sources
                .iter()
                .flat_map(|source| {
                    let range = &parts[source.part].indices;
                    indices[range.start as usize..range.end as usize]
                        .iter()
                        .copied()
                })
                .filter(|index| seen.insert(*index))
                .collect();
        }
        let part_count = parts.len();
        let index_data = indices.clone();
        let index_upload = UploadCache::initialized(bytemuck::cast_slice(&indices));
        let position_upload = UploadCache::initialized(bytemuck::cast_slice(&rest));
        Ok(Self {
            device,
            queue,
            surface,
            #[cfg(target_os = "android")]
            adapter,
            normal,
            multiply,
            mask_pipeline,
            mipmap,
            uniform,
            uniform_group,
            texture_layout: sampled,
            sampler,
            positions,
            uvs: uv_buffer,
            indices: index_buffer,
            mask_indices,
            rest,
            rest_indices: indices,
            index_data,
            cull,
            uniform_data: Vec::with_capacity((capacity + 1) * STRIDE),
            position_upload,
            index_upload,
            uniform_upload: UploadCache::default(),
            parts,
            masks,
            mask_atlas,
            textures: vec![],
            empty,
            multisampled_output,
            alpha_target: None,
            surface_blit,
            width,
            height,
            camera,
            display: vec![[0.; 13]; part_count],
            #[cfg(target_arch = "wasm32")]
            adapter: adapter_info,
            draws: 0,
            mask_passes: 0,
            batches: 0,
            upload_bytes: 0,
            upload_calls: 0,
            config,
            samples,
            alpha_sampler: None,
            alpha_size: None,
            alpha_readback: None,
            #[cfg(target_os = "android")]
            backdrop: None,
            #[cfg(target_os = "android")]
            backdrop_picture: None,
            #[cfg(target_os = "android")]
            backdrop_blur: None,
            #[cfg(target_os = "android")]
            backdrop_blur_layout: Default::default(),
            #[cfg(target_os = "android")]
            android_clip_height: None,
            #[cfg(target_os = "android")]
            picture_view: None,
            #[cfg(target_os = "android")]
            submitted_frames: 0,
        })
    }
    #[cfg(target_os = "android")]
    pub(crate) fn replace_android_surface(
        &mut self,
        surface: wgpu::Surface<'static>,
    ) -> Result<(), String> {
        let capabilities = surface.get_capabilities(&self.adapter);
        if !capabilities.formats.contains(&self.config.format)
            || (self.config.alpha_mode != wgpu::CompositeAlphaMode::Auto
                && !capabilities.alpha_modes.contains(&self.config.alpha_mode))
            || !capabilities
                .present_modes
                .contains(&self.config.present_mode)
        {
            return Err("The new Android surface cannot use the active Puppet swapchain".into());
        }
        self.surface = surface;
        self.surface.configure(&self.device, &self.config);
        Ok(())
    }

    #[cfg(target_os = "android")]
    pub(crate) fn set_backdrop(&mut self, colors: [[f32; 4]; 2]) {
        self.backdrop = Some(backdrop::Backdrop::new(
            &self.device,
            self.config.format,
            self.samples,
            colors,
        ));
    }

    #[cfg(target_os = "android")]
    pub(crate) fn set_stage_picture(&mut self, picture: Option<(image::RgbaImage, f32)>) {
        self.backdrop_picture = picture.map(|(rgba, position_x)| {
            backdrop::Picture::new(
                &self.device,
                &self.queue,
                self.config.format,
                self.samples,
                &rgba,
                position_x,
            )
        });
    }
    #[cfg(target_os = "android")]
    pub(crate) fn set_backdrop_blur(&mut self, layout: backdrop_blur::BackdropBlurLayout) -> bool {
        if layout == self.backdrop_blur_layout {
            return false;
        }
        self.backdrop_blur_layout = layout;
        if let Some(blur) = &mut self.backdrop_blur {
            blur.invalidate_layout();
        }
        true
    }
    pub fn request_alpha(&mut self, width: u32, height: u32) {
        self.alpha_size = ((1..=512).contains(&width)
            && (1..=512).contains(&height)
            && (self.surface_blit.is_some()
                || self
                    .config
                    .usage
                    .contains(wgpu::TextureUsages::TEXTURE_BINDING)))
        .then_some([width, height]);
    }
    pub fn alpha_buffer(&mut self) -> Option<wgpu::Buffer> {
        self.alpha_readback.take()
    }
    pub(crate) async fn read_alpha(
        device: &wgpu::Device,
        buffer: wgpu::Buffer,
    ) -> Result<Vec<u8>, String> {
        alpha::read_alpha(device, buffer).await
    }
    pub fn view(&mut self, camera: [f32; 4]) {
        self.camera = camera;
    }
    pub fn resize(&mut self, width: u32, height: u32) {
        if self.width == width && self.height == height {
            return;
        }
        self.width = width;
        self.height = height;
        self.alpha_target = None;
        self.config.width = width;
        self.config.height = height;
        self.surface.configure(&self.device, &self.config);
        self.multisampled_output = multisampled_target(
            &self.device,
            self.config.format,
            width,
            height,
            self.samples,
        );
        if let Some(atlas) = &mut self.mask_atlas {
            *atlas = atlas::MaskAtlas::default();
        }
        #[cfg(not(target_os = "android"))]
        for mask in &mut self.masks {
            mask.target = None;
            mask.bounds = [0, 0, 1, 1];
        }
    }
    #[cfg(target_arch = "wasm32")]
    pub fn info(&self) -> String {
        serde_json::json!({"backend":self.adapter,"width":self.width,"height":self.height,"draws":self.draws,"batches":self.batches,"maskPasses":self.mask_passes,"uploadBytes":self.upload_bytes,"uploadCalls":self.upload_calls,"readback":false,"presentation":"wgpu GPU Canvas"}).to_string()
    }
}
