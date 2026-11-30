use super::*;

pub(super) fn update(world: &World) {
    if world.contains_resource::<crate::preview::Settings>() {
        let texts = world
            .get_non_send::<ScriptHandle>()
            .map(|script| {
                let script = script.borrow();
                (
                    script.component_preview(),
                    script.effect_preview(),
                    script.memo_preview(),
                    script.list_preview(),
                    script.spawn_preview(),
                    script.frame_preview(),
                    super::properties::preview(world),
                    script.example_preview(),
                )
            })
            .unwrap_or_default();
        #[cfg(target_arch = "wasm32")]
        for (id, text) in [
            ("runtime-state", texts.0),
            ("effect-state", texts.1),
            ("memo-state", texts.2),
            ("list-state", texts.3),
            ("spawn-state", texts.4),
            ("frame-state", texts.5),
            ("props-state", texts.6),
            ("example-state", texts.7),
        ] {
            if let Some(element) = web_sys::window()
                .and_then(|window| window.document())
                .and_then(|document| document.get_element_by_id(id))
            {
                element.set_text_content(Some(&text));
            }
        }
        #[cfg(not(target_arch = "wasm32"))]
        let _ = texts;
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
