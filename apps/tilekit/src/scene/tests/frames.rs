use super::*;

#[test]
fn blocked_layout_keeps_bevy_transforms_and_the_next_click_moves_the_same_entities() {
    let mut script =
        GameScript::new(include_str!("../../../assets/collision.luau").into()).unwrap();
    let mut initial = script.start_layout().unwrap();
    initial.scenes.push(crate::script::SceneId::DEFAULT);
    let script = std::rc::Rc::new(std::cell::RefCell::new(script));
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_non_send(script.clone())
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>()
        .init_resource::<RayMap>()
        .add_systems(
            PostUpdate,
            flush_script.before(bevy::transform::TransformSystems::Propagate),
        );
    apply_changes(app.world_mut(), initial).unwrap();
    let blocks = &app.world().resource::<SceneRegistry>().blocks;
    let entities = [blocks["block-2"], blocks["block-3"]];
    for expected in [[1., -1.], [1., -1.], [0., 0.]] {
        script
            .borrow_mut()
            .dispatch_click(
                crate::script::ClickInput {
                    target: "block-2".into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                crate::script::ClickQueries {
                    local_position: &mut |_, point| Ok(point),
                    raycast_all: &mut || Ok(Vec::new()),
                },
            )
            .unwrap();
        app.update();
        assert_eq!(
            entities.map(|entity| app
                .world()
                .get::<GlobalTransform>(entity)
                .unwrap()
                .translation()
                .x),
            expected
        );
    }
    let blocks = &app.world().resource::<SceneRegistry>().blocks;
    assert_eq!([blocks["block-2"], blocks["block-3"]], entities);
}

#[test]
fn same_frame_pointer_clicks_flush_once_before_global_transform_propagation() {
    use bevy::{
        camera::NormalizedRenderTarget,
        picking::{
            backend::HitData,
            pointer::{Location, PointerButton, PointerId},
        },
    };

    #[derive(Resource, Default)]
    struct Inputs(Vec<Pointer<Click>>);

    let mut script = GameScript::new(r#"return function()
            local model=engine.create_box_model({size={x=1,y=1,z=1},color={r=0,g=0,b=1}})
            local value,set_value=engine.create_signal(0)
            local trace=""
            local total=engine.create_memo(function() return value()*2 end)
            engine.create_effect(function()
                local current=total()
                if current~=0 and (current~=4 or trace~="12") then intermediate_effect_ran() end
                engine.on_cleanup(function() end)
            end)
            return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function(event)
                trace..=event.screen_position.x
                set_value(value()+1)
            end},engine.block(model,{occupied_cells={{x=0,y=0,z=0}},cell=function() return {x=2+total(),y=0,z=0} end})))
        end"#.into()).unwrap();
    let blocks = script.spawn().unwrap();
    let script = std::rc::Rc::new(std::cell::RefCell::new(script));
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_non_send(script.clone())
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>()
        .init_resource::<RayMap>()
        .init_resource::<Inputs>()
        .add_systems(Update, |world: &mut World| {
            let inputs = std::mem::take(&mut world.resource_mut::<Inputs>().0);
            for input in inputs {
                world.trigger(input);
            }
            if world
                .non_send::<ScriptHandle>()
                .borrow()
                .has_pending_frame()
            {
                assert!(
                    world
                        .non_send::<ScriptHandle>()
                        .borrow()
                        .memo_preview()
                        .contains("계산 1")
                );
                let entity = world.resource::<SceneRegistry>().blocks["block-2"];
                assert_eq!(world.get::<Transform>(entity).unwrap().translation.x, 2.);
            }
        })
        .add_systems(
            PostUpdate,
            flush_script.before(bevy::transform::TransformSystems::Propagate),
        );
    apply_changes(
        app.world_mut(),
        WorldChanges {
            scenes: vec![crate::script::SceneId::DEFAULT],
            spawns: blocks,
            ..default()
        },
    )
    .unwrap();
    let parent = app.world().resource::<SceneRegistry>().blocks["block-1"];
    let child = app.world().resource::<SceneRegistry>().blocks["block-2"];
    let target = app
        .world_mut()
        .query::<(Entity, &Visual)>()
        .iter(app.world())
        .find(|(_, visual)| visual.owner == parent)
        .unwrap()
        .0;
    let camera = app.world_mut().spawn_empty().id();
    let inputs = (1..=2)
        .map(|x| {
            Pointer::new(
                PointerId::Mouse,
                Location {
                    target: NormalizedRenderTarget::None {
                        width: 960,
                        height: 600,
                    },
                    position: Vec2::new(x as f32, 0.),
                },
                Click {
                    button: PointerButton::Primary,
                    hit: HitData::new(camera, 1., None, None),
                    duration: std::time::Duration::ZERO,
                    count: 1,
                },
                target,
            )
        })
        .collect();
    app.world_mut().resource_mut::<Inputs>().0 = inputs;
    app.update();
    assert_eq!(
        app.world()
            .get::<GlobalTransform>(child)
            .unwrap()
            .translation()
            .x,
        6.
    );
    assert_eq!(
        app.world().resource::<SceneRegistry>().blocks["block-2"],
        child
    );
    assert!(script.borrow().memo_preview().contains("계산 2"));
    assert_eq!(
        script.borrow().effect_preview(),
        "effect 활성 1 · 실행 2 · cleanup 1"
    );
    assert!(!script.borrow().has_pending_frame());
    app.update();
    assert!(script.borrow().memo_preview().contains("계산 2"));
    assert_eq!(
        script.borrow().effect_preview(),
        "effect 활성 1 · 실행 2 · cleanup 1"
    );
}
