//! Adapter and swapchain setup shared by native windows and browser canvases.

pub(super) struct ConfiguredSurface {
    pub(super) adapter: wgpu::Adapter,
    pub(super) device: wgpu::Device,
    pub(super) queue: wgpu::Queue,
    pub(super) config: wgpu::SurfaceConfiguration,
}

pub(super) async fn configure(
    instance: &wgpu::Instance,
    surface: &wgpu::Surface<'_>,
    [width, height]: [u32; 2],
    alpha_capture: bool,
) -> Result<ConfiguredSurface, String> {
    let adapter = instance
        .request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: Some(surface),
            force_fallback_adapter: false,
        })
        .await
        .map_err(|e| e.to_string())?;
    let (device, queue) = adapter
        .request_device(&wgpu::DeviceDescriptor {
            label: Some("Poffo GPU renderer"),
            required_limits: wgpu::Limits::downlevel_defaults().using_resolution(adapter.limits()),
            ..Default::default()
        })
        .await
        .map_err(|e| e.to_string())?;
    let caps = surface.get_capabilities(&adapter);
    let mut config = surface
        .get_default_config(&adapter, width, height)
        .ok_or("surface configuration")?;
    config.format = *caps
        .formats
        .iter()
        .find(|f| !f.is_srgb())
        .unwrap_or(&config.format);
    #[cfg(target_arch = "wasm32")]
    {
        // The browser backend maps this to GPUCanvasAlphaMode::Premultiplied.
        config.alpha_mode = wgpu::CompositeAlphaMode::PreMultiplied;
    }
    #[cfg(target_os = "macos")]
    {
        // This makes CAMetalLayer non-opaque and preserves premultiplied pixel values.
        config.alpha_mode = wgpu::CompositeAlphaMode::PostMultiplied;
        if !caps.alpha_modes.contains(&config.alpha_mode) {
            return Err("Metal surface does not support transparency".into());
        }
    }
    #[cfg(windows)]
    {
        config.alpha_mode = wgpu::CompositeAlphaMode::PreMultiplied;
        if !caps.alpha_modes.contains(&config.alpha_mode) {
            return Err("DirectX 12 surface does not support transparency".into());
        }
    }
    if cfg!(target_arch = "wasm32") && alpha_capture {
        // GPUCanvasConfiguration can expose the resolved color texture for sampling.
        config.usage |= wgpu::TextureUsages::TEXTURE_BINDING;
    }
    surface.configure(&device, &config);
    Ok(ConfiguredSurface {
        adapter,
        device,
        queue,
        config,
    })
}
