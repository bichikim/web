use super::*;
use crate::script::{SceneId, SoundSettings};

#[derive(Component)]
pub(super) struct Emitter {
    pub scene: SceneId,
    pub settings: SoundSettings,
}

impl Emitter {
    pub(super) fn new(scene: SceneId, settings: SoundSettings) -> Self {
        Self { scene, settings }
    }
}

#[cfg(target_arch = "wasm32")]
pub use web::close;

#[cfg(target_arch = "wasm32")]
pub(super) use web::play;

#[cfg(target_arch = "wasm32")]
pub fn install(app: &mut App) {
    use bevy::transform::TransformSystems;
    app.add_systems(PostUpdate, web::sync.after(TransformSystems::Propagate));
}

#[cfg(target_arch = "wasm32")]
#[path = "audio/web.rs"]
mod web;
