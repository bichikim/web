use std::cell::Cell;

use bevy::{
    anti_alias::{fxaa::Fxaa, smaa::Smaa},
    core_pipeline::core_3d::CORE_3D_DEPTH_FORMAT,
    prelude::*,
    render::{
        render_resource::{DownlevelFlags, TextureFormat, TextureFormatFeatureFlags, WgpuFeatures},
        renderer::{RenderAdapter, RenderDevice},
        view::Msaa,
    },
};

const MSAA_SAMPLES: [u8; 3] = [2, 4, 8];
#[cfg(not(target_arch = "wasm32"))]
pub(super) const ALL_MSAA_SAMPLES: u8 = 2 | 4 | 8;

/// Anti-aliasing for all of the engine's 3D cameras.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Resource, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum AntiAliasing {
    Off,
    Fxaa,
    Smaa,
    Msaa2,
    #[default]
    Msaa4,
    Msaa8,
}

impl AntiAliasing {
    fn msaa(self) -> Msaa {
        match self {
            Self::Msaa2 => Msaa::Sample2,
            Self::Msaa4 => Msaa::Sample4,
            Self::Msaa8 => Msaa::Sample8,
            _ => Msaa::Off,
        }
    }

    fn supported(self, samples: u8) -> bool {
        let count = self.msaa().samples() as u8;
        count == 1 || samples & count != 0
    }
}

#[derive(Resource)]
pub(super) struct MsaaSampleLimit(pub u8);

#[derive(Clone, Copy)]
struct Settings {
    mode: AntiAliasing,
    samples: Option<u8>,
}

impl Settings {
    const INITIAL: Self = Self {
        mode: AntiAliasing::Msaa4,
        samples: None,
    };
}

thread_local! {
    static SETTINGS: Cell<Settings> = const { Cell::new(Settings::INITIAL) };
}

/// The requested anti-aliasing mode for the current engine session.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn anti_aliasing() -> AntiAliasing {
    SETTINGS.get().mode
}

/// The active renderer's supported multisample counts. Empty before initialization.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn supported_msaa_samples() -> Vec<u8> {
    let samples = SETTINGS.get().samples.unwrap_or(0);
    MSAA_SAMPLES
        .into_iter()
        .filter(|count| samples & count != 0)
        .collect()
}

/// Set the startup preference, or request a change from the host thread after startup.
/// Startup falls back to a supported default. While running, an unsupported mode returns an error.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn set_anti_aliasing(mode: AntiAliasing) -> Result<(), String> {
    let mut settings = SETTINGS.get();
    if settings
        .samples
        .is_some_and(|samples| !mode.supported(samples))
    {
        let count = mode.msaa().samples();
        return Err(format!(
            "현재 그래픽 장치에서는 MSAA {count}×를 지원하지 않습니다."
        ));
    }
    settings.mode = mode;
    SETTINGS.set(settings);
    Ok(())
}

pub(super) fn initialize(world: &mut World) {
    let adapter = world.resource::<RenderAdapter>();
    let features = world.resource::<RenderDevice>().features();
    let adapter_formats = features.contains(WgpuFeatures::TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES)
        || !adapter
            .get_downlevel_capabilities()
            .flags
            .contains(DownlevelFlags::WEBGPU_TEXTURE_FORMAT_SUPPORT);
    let flags = |format: TextureFormat| {
        if adapter_formats {
            adapter.get_texture_format_features(format).flags
        } else {
            format.guaranteed_format_features(features).flags
        }
    };
    // The window cameras use an sRGB color target and Bevy's default 3D depth format.
    let color = flags(TextureFormat::Rgba8UnormSrgb);
    let depth = flags(CORE_3D_DEPTH_FORMAT);
    let limit = world.resource::<MsaaSampleLimit>().0;
    let samples = MSAA_SAMPLES
        .into_iter()
        .filter(|&count| {
            limit & count != 0
                && color.contains(TextureFormatFeatureFlags::MULTISAMPLE_RESOLVE)
                && color.sample_count_supported(count.into())
                && depth.sample_count_supported(count.into())
        })
        .fold(0, |supported, count| supported | count);
    let preferred = anti_aliasing();
    let mode = [preferred, AntiAliasing::default()]
        .into_iter()
        .find(|mode| mode.supported(samples))
        .unwrap_or(AntiAliasing::Off);
    SETTINGS.set(Settings {
        mode,
        samples: Some(samples),
    });
    world.insert_resource(mode);
}

pub(super) fn clear() {
    SETTINGS.set(Settings::INITIAL);
}

pub(super) fn apply_pending(world: &mut World) {
    let mode = anti_aliasing();
    if *world.resource::<AntiAliasing>() == mode {
        return;
    }
    world.insert_resource(mode);
    let cameras = world
        .query_filtered::<Entity, With<Camera3d>>()
        .iter(world)
        .collect::<Vec<_>>();
    for camera in cameras {
        configure_camera(world, camera);
    }
}

pub(crate) fn configure_camera(world: &mut World, camera: Entity) {
    let mode = world
        .get_resource::<AntiAliasing>()
        .copied()
        .unwrap_or_default();
    let mut camera = world.entity_mut(camera);
    camera.insert(mode.msaa());
    match mode {
        AntiAliasing::Fxaa => {
            camera.remove::<Smaa>().insert(Fxaa::default());
        }
        AntiAliasing::Smaa => {
            camera.remove::<Fxaa>().insert(Smaa::default());
        }
        _ => {
            camera.remove::<(Fxaa, Smaa)>();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_existing_and_new_cameras_and_rejects_unsupported_samples() {
        SETTINGS.set(Settings {
            mode: AntiAliasing::Msaa4,
            samples: Some(4),
        });
        let mut world = World::new();
        world.insert_resource(AntiAliasing::Msaa4);
        let existing = world.spawn(Camera3d::default()).id();

        for (mode, msaa, fxaa, smaa) in [
            (AntiAliasing::Fxaa, Msaa::Off, true, false),
            (AntiAliasing::Smaa, Msaa::Off, false, true),
            (AntiAliasing::Off, Msaa::Off, false, false),
            (AntiAliasing::Msaa4, Msaa::Sample4, false, false),
        ] {
            set_anti_aliasing(mode).unwrap();
            apply_pending(&mut world);
            let new = world.spawn(Camera3d::default()).id();
            configure_camera(&mut world, new);
            for id in [existing, new] {
                let camera = world.entity(id);
                assert_eq!(camera.get::<Msaa>(), Some(&msaa));
                assert_eq!(camera.contains::<Fxaa>(), fxaa);
                assert_eq!(camera.contains::<Smaa>(), smaa);
            }
            world.despawn(new);
        }

        assert_eq!(supported_msaa_samples(), [4]);
        assert!(set_anti_aliasing(AntiAliasing::Msaa8).is_err());
        assert_eq!(anti_aliasing(), AntiAliasing::Msaa4);
        clear();
    }
}
