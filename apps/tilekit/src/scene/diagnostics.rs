use super::*;

#[cfg(target_arch = "wasm32")]
pub(super) fn update(world: &World) {
    if !world.contains_resource::<crate::preview::Settings>() {
        return;
    }
    let Some(document) = web_sys::window().and_then(|window| window.document()) else {
        return;
    };
    let Some(script) = world.get_non_send::<ScriptHandle>() else {
        return;
    };
    let script = script.borrow();
    let publish = |id, text: String| {
        if let Some(element) = document.get_element_by_id(id)
            && element.text_content().as_deref() != Some(&text)
        {
            element.set_text_content(Some(&text));
        }
    };
    let panel_visible = |id| {
        document
            .get_element_by_id(id)
            .is_some_and(|element| !element.has_attribute("hidden"))
    };
    if panel_visible("debug-status") {
        publish("runtime-state", script.component_preview());
        publish("effect-state", script.effect_preview());
        publish("memo-state", script.memo_preview());
        publish("list-state", script.list_preview());
        publish("spawn-state", script.spawn_preview());
    }
    if panel_visible("props-status") {
        publish("props-state", super::properties::preview(world));
    }
    publish("example-state", script.example_preview());
    // The host also uses this mutation as the completion signal for preview controls.
    if let Some(frame) = document.get_element_by_id("frame-state") {
        frame.set_text_content(Some(&script.frame_preview()));
    }
}

pub(crate) fn preview_clicks(world: &mut World, count: u8) -> Result<(), String> {
    use bevy::{
        camera::NormalizedRenderTarget,
        picking::{
            backend::HitData,
            pointer::{Location, PointerButton, PointerId},
        },
    };
    let active = world.resource::<SceneRegistry>().active;
    let target = world
        .query::<(Entity, &Visual)>()
        .iter(world)
        .filter_map(|(entity, visual)| Some((entity, world.get::<Block>(visual.owner)?)))
        .filter(|(_, block)| block.scene == active)
        .min_by(|(_, a), (_, b)| a.id.cmp(&b.id))
        .map(|(entity, _)| entity)
        .ok_or("클릭할 모델이 없습니다.")?;
    let camera = world
        .query_filtered::<(Entity, &Camera), With<Camera3d>>()
        .iter(world)
        .find(|(_, camera)| camera.is_active)
        .map(|(entity, _)| entity)
        .ok_or("카메라가 없습니다.")?;
    for label in 1..=count {
        world.trigger(Pointer::new(
            PointerId::Mouse,
            Location {
                target: NormalizedRenderTarget::None {
                    width: 960,
                    height: 600,
                },
                position: Vec2::new(label as f32, 0.),
            },
            Click {
                button: PointerButton::Primary,
                hit: HitData::new(camera, 0., None, None),
                duration: std::time::Duration::ZERO,
                count: 1,
            },
            target,
        ));
    }
    Ok(())
}
