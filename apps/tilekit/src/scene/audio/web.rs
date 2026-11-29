use super::*;
use crate::script::SoundPlayback;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "/web/audio.js")]
extern "C" {
    #[wasm_bindgen(catch, js_name = setAudioEnabled)]
    fn set_enabled(enabled: bool) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(js_name = closeAudio)]
    fn close_audio();
    #[wasm_bindgen(catch, js_name = reloadClip)]
    fn reload_clip(clip: &str) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(js_name = configureVoice)]
    fn configure_voice(
        id: u64,
        clip: &str,
        playing: bool,
        looping: bool,
        volume: f32,
        spatial: bool,
        transient: bool,
    );
    #[wasm_bindgen(js_name = moveVoice)]
    fn move_voice(id: u64, x: f32, y: f32, z: f32);
    #[wasm_bindgen(js_name = moveListener)]
    fn move_listener(x: f32, y: f32, z: f32, fx: f32, fy: f32, fz: f32, ux: f32, uy: f32, uz: f32);
    #[wasm_bindgen(js_name = removeVoice)]
    fn remove_voice(id: u64);
    #[wasm_bindgen(js_name = voiceFinished)]
    fn voice_finished(id: u64) -> bool;
}

#[wasm_bindgen]
pub fn set_game_audio_enabled(enabled: bool) -> Result<JsValue, JsValue> {
    set_enabled(enabled)
}

#[wasm_bindgen]
pub fn reload_game_audio_asset(clip: &str) -> Result<JsValue, JsValue> {
    if !clip.starts_with("sounds/") || clip.split('/').any(|part| matches!(part, "" | "." | "..")) {
        return Err(JsValue::from_str("사운드 경로가 유효하지 않습니다."));
    }
    reload_clip(clip)
}

pub fn close() {
    close_audio();
}

#[derive(Component)]
pub struct OneShot;

pub(in crate::scene) fn play(
    world: &mut World,
    registry: &SceneRegistry,
    sounds: Vec<SoundPlayback>,
) {
    if sounds.is_empty() {
        return;
    }
    let remaining = 32usize.saturating_sub(
        world
            .query_filtered::<Entity, With<OneShot>>()
            .iter(world)
            .count(),
    );
    let parents = sounds.into_iter().filter_map(|sound| {
        if sound.scene != registry.active {
            return None;
        }
        let parent = match &sound.parent {
            Some(id) => registry.blocks.get(id),
            None => registry.scenes.get(&sound.scene),
        }?;
        Some((*parent, sound))
    });
    for (parent, sound) in parents.take(remaining) {
        world.spawn((
            OneShot,
            Emitter::new(sound.scene, sound.settings),
            Transform::default(),
            ChildOf(parent),
        ));
    }
}

#[derive(PartialEq)]
struct Voice {
    settings: SoundSettings,
    position: Vec3,
}

#[derive(Default)]
pub struct State {
    voices: BTreeMap<Entity, Voice>,
    listener: Option<(Vec3, Vec3, Vec3)>,
}

pub(super) fn sync(
    script: NonSend<ScriptHandle>,
    registry: Res<SceneRegistry>,
    emitters: Query<(Entity, &Emitter, &GlobalTransform, Has<OneShot>)>,
    cameras: Query<(&Camera, &GlobalTransform), With<Camera3d>>,
    mut state: Local<State>,
    mut commands: Commands,
) {
    if emitters.is_empty() && state.voices.is_empty() {
        return;
    }
    let running = script.borrow().is_running();
    state.voices.retain(|id, _| {
        if running
            && emitters
                .get(*id)
                .is_ok_and(|(_, emitter, _, _)| emitter.scene == registry.active)
        {
            return true;
        }
        remove_voice(id.to_bits());
        false
    });
    if !running {
        return;
    }
    if let Some((_, transform)) = cameras.iter().find(|(camera, _)| camera.is_active) {
        let position = transform.translation();
        let forward = *transform.forward();
        let up = *transform.up();
        let listener = (position, forward, up);
        if state.listener != Some(listener) {
            state.listener = Some(listener);
            move_listener(
                position.x, position.y, position.z, forward.x, forward.y, forward.z, up.x, up.y,
                up.z,
            );
        }
    }
    for (entity, emitter, transform, one_shot) in &emitters {
        let id = entity.to_bits();
        if emitter.scene != registry.active || (one_shot && voice_finished(id)) {
            if one_shot {
                commands.entity(entity).despawn();
                state.voices.remove(&entity);
                remove_voice(id);
            }
            continue;
        }
        let settings = &emitter.settings;
        let position = transform.translation();
        let previous = state.voices.get(&entity);
        if previous.is_none_or(|voice| &voice.settings != settings) {
            configure_voice(
                id,
                &settings.clip,
                settings.playing,
                settings.looping,
                settings.volume,
                settings.spatial,
                one_shot,
            );
        }
        if previous.is_none_or(|voice| voice.position != position) {
            move_voice(id, position.x, position.y, position.z);
        }
        if previous.is_none_or(|voice| &voice.settings != settings || voice.position != position) {
            state.voices.insert(
                entity,
                Voice {
                    settings: settings.clone(),
                    position,
                },
            );
        }
    }
}
