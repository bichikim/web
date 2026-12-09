use super::*;
use bevy::{
    camera::RenderTargetInfo,
    input::{
        ButtonState,
        keyboard::{Key, KeyboardFocusLost, KeyboardInput},
    },
    transform::TransformSystems,
    window::PrimaryWindow,
};

fn press(app: &mut App, window: Entity, key_code: KeyCode, logical_key: Key) {
    for state in [ButtonState::Pressed, ButtonState::Released] {
        app.world_mut().write_message(KeyboardInput {
            key_code,
            logical_key: logical_key.clone(),
            state,
            text: None,
            repeat: false,
            window,
        });
    }
    app.update();
}

fn check_pose(world: &World, camera: Entity, expected: f32) {
    let actor = world.resource::<SceneRegistry>().blocks["block-8"];
    let head = world
        .get::<Children>(actor)
        .unwrap()
        .iter()
        .find(|entity| {
            world.get::<Visual>(*entity).is_some()
                && world.get::<Transform>(*entity).unwrap().translation.y == 0.68
        })
        .unwrap();
    for entity in [camera, head] {
        assert_eq!(
            world
                .get::<GlobalTransform>(entity)
                .unwrap()
                .translation()
                .x,
            expected
        );
    }
    assert_eq!(
        world.get::<Camera>(camera).unwrap().physical_target_size(),
        Some(UVec2::new(960, 600))
    );
}

#[test]
fn native_keys_walk_on_committed_cells_and_camera_follows_the_interpolated_step() {
    let mut script = GameScript::with_modules(
        include_str!("../../../assets/explore.luau").into(),
        "explore.luau",
        vec![(
            "common/controls.luau".into(),
            include_str!("../../../assets/common/controls.luau").into(),
        )],
    )
    .unwrap();
    script.enable_frame_metrics();
    let mut initial = script.start_layout().unwrap();
    initial.scenes = script.scene_snapshot().scenes;
    let script = std::rc::Rc::new(std::cell::RefCell::new(script));
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_non_send(script.clone())
        .insert_resource(InitialWorld(initial))
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .add_message::<KeyboardInput>()
        .add_message::<KeyboardFocusLost>()
        .add_systems(Startup, setup)
        .add_systems(
            Update,
            (crate::input::keyboard, crate::input::dispatch).chain(),
        )
        .add_systems(PostUpdate, flush_script.before(TransformSystems::Propagate));
    let window = app.world_mut().spawn(PrimaryWindow).id();
    press(&mut app, window, KeyCode::ArrowLeft, Key::ArrowLeft);
    let world = app.world_mut();
    let camera = world
        .query_filtered::<Entity, (With<Camera3d>, With<nodes::ManagedNode>)>()
        .single(world)
        .unwrap();
    world
        .get_mut::<Camera>(camera)
        .unwrap()
        .computed
        .target_info = Some(RenderTargetInfo {
        physical_size: UVec2::new(960, 600),
        scale_factor: 1.0,
    });
    assert!(
        script
            .borrow()
            .example_preview()
            .contains("걸음 0 · 길이 막혀")
    );
    check_pose(app.world(), camera, 1.5);

    press(&mut app, window, KeyCode::ArrowRight, Key::ArrowRight);
    assert!(
        script
            .borrow()
            .example_preview()
            .contains("위치 (2, 2) · 걸음 0 · 이동 중")
    );
    check_pose(app.world(), camera, 1.5);
    script.borrow().tick_tweens(0.08).unwrap();
    app.update();
    check_pose(app.world(), camera, 2.0);
    script.borrow().tick_tweens(0.08).unwrap();
    app.update();
    check_pose(app.world(), camera, 2.5);

    press(&mut app, window, KeyCode::Space, Key::Space);
    assert!(
        script
            .borrow()
            .example_preview()
            .contains("안내인: 마을에 온 걸 환영해요!")
    );
}

#[test]
fn queued_actions_use_the_active_callback_after_the_previous_scope_unmounts() {
    use crate::Action;

    let mut script = GameScript::new(
        r#"return function()
        local unmount
        local status = ""
        local Next = engine.component(function()
            engine.on_action(function(action) status ..= action end)
        end)
        local First = engine.component(function()
            engine.on_action(function(action)
                status ..= action
                unmount()
                engine.mount(Next())
            end)
        end)
        unmount = engine.mount(First())
        return nil, function() return status end
    end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Left);
    script.queue_action(Action::Interact);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "left");
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "leftinteract");
}

#[test]
fn unmounting_the_input_handler_releases_its_held_action() {
    let mut script = GameScript::new(
        r#"return function()
            local repeats = 0
            local Controls = engine.component(function()
                engine.on_input(function(event)
                    if event.kind == "key" and event.pressed then engine.input.hold_action("aim") end
                end)
                return {}
            end)
            local unmount = engine.mount(Controls())
            engine.on_action(function(action)
                if action == "aim" then repeats += 1 else unmount() end
            end)
            return nil, function() return "반복 " .. repeats end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.set_input_key("KeyJ".into(), true);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "반복 1");

    script.queue_action(crate::Action::Cancel);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "반복 1");
}
