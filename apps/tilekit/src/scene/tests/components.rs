use super::*;

#[test]
fn lifecycle_example_recreates_when_targets_and_restores_placed_target_state() {
    let mut script =
        GameScript::new(std::fs::read_to_string("assets/lifecycle.luau").unwrap()).unwrap();
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>()
        .init_resource::<crate::preview::Settings>();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 4);
    assert_eq!(
        script.spawn_preview(),
        "on_spawn 활성 2 · 실행 2 · cleanup 0"
    );
    apply_changes(
        app.world_mut(),
        WorldChanges {
            scenes: script.scene_snapshot().scenes,
            spawns: blocks,
            orders: script.block_orders(),
            ..default()
        },
    )
    .unwrap();
    app.update();
    let controllers = [
        app.world().resource::<SceneRegistry>().blocks["block-1"],
        app.world().resource::<SceneRegistry>().blocks["block-2"],
    ];
    let click = |script: &mut GameScript, id: &str| {
        let mut local = |_: &str, point| Ok(point);
        let mut raycast = || Ok(Vec::new());
        script
            .click(
                ClickInput {
                    target: id.into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )
            .unwrap()
    };
    for id in ["block-3", "block-4"] {
        let changes = click(&mut script, id);
        assert_eq!(changes.colors[0].color, [1., 0.45, 0.18]);
        apply_changes(app.world_mut(), changes).unwrap();
    }
    apply_changes(app.world_mut(), click(&mut script, "block-1")).unwrap();
    assert!(
        !app.world()
            .resource::<SceneRegistry>()
            .blocks
            .contains_key("block-3")
    );
    assert!(script.effect_preview().contains("effect 활성 1"));
    let changes = click(&mut script, "block-1");
    assert_eq!(changes.spawns[0].id, "block-5");
    assert_eq!(changes.spawns[0].color, [0.25, 0.55, 1.]);
    apply_changes(app.world_mut(), changes).unwrap();
    let before = script.effect_preview();
    assert_eq!(
        script.spawn_preview(),
        "on_spawn 활성 2 · 실행 3 · cleanup 1"
    );
    apply_changes(app.world_mut(), click(&mut script, "block-2")).unwrap();
    assert!(
        !app.world()
            .resource::<SceneRegistry>()
            .blocks
            .contains_key("block-4")
    );
    assert!(!script.has_click_handler("block-4"));
    assert!(script.component_preview().contains("배치 3/4"));
    assert!(script.component_preview().contains("블록 4 · 구독 4"));
    assert_eq!(script.effect_preview(), before);
    assert_eq!(
        script.spawn_preview(),
        "on_spawn 활성 1 · 실행 3 · cleanup 2"
    );
    let changes = click(&mut script, "block-2");
    assert_eq!(changes.spawns[0].id, "block-4");
    assert_eq!(changes.spawns[0].color, [1., 0.45, 0.18]);
    apply_changes(app.world_mut(), changes).unwrap();
    assert!(script.component_preview().contains("컴포넌트 실행 6"));
    assert_eq!(
        script.spawn_preview(),
        "on_spawn 활성 2 · 실행 4 · cleanup 2"
    );
    let changes = click(&mut script, "block-4");
    assert_eq!(changes.colors[0].color, [0.3, 0.85, 0.55]);
    apply_changes(app.world_mut(), changes).unwrap();
    for (id, entity) in ["block-1", "block-2"].into_iter().zip(controllers) {
        assert_eq!(app.world().resource::<SceneRegistry>().blocks[id], entity);
    }
}

#[test]
fn component_cell_moves_and_child_reorders_keep_the_existing_bevy_entities() {
    let mut script =
        GameScript::new(std::fs::read_to_string("assets/block.luau").unwrap()).unwrap();
    let blocks = script.spawn().unwrap();
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>()
        .init_resource::<crate::preview::Settings>();
    apply_changes(
        app.world_mut(),
        WorldChanges {
            scenes: script.scene_snapshot().scenes,
            spawns: blocks,
            orders: script.block_orders(),
            ..default()
        },
    )
    .unwrap();
    app.update();
    let entities = app.world().resource::<SceneRegistry>().blocks.clone();
    let root = entities["block-1"];
    let moving = entities["block-2"];
    let materials = app.world().resource::<Assets<StandardMaterial>>().len();
    let meshes = app.world().resource::<Assets<Mesh>>().len();
    for index in 0..12 {
        let id = if index % 2 == 0 { "block-2" } else { "block-1" };
        let mut local = |_: &str, point| Ok(point);
        let mut raycast = || Ok(Vec::new());
        let changes = script
            .click(
                ClickInput {
                    target: id.into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )
            .unwrap();
        assert!(changes.spawns.is_empty());
        assert!(changes.despawns.is_empty());
        apply_changes(app.world_mut(), changes).unwrap();
        app.update();
        assert_eq!(app.world().resource::<SceneRegistry>().blocks, entities);
    }
    assert_eq!(
        app.world().get::<Transform>(moving).unwrap().translation,
        Vec3::new(2., 0., 0.)
    );
    let children = app
        .world()
        .get::<Children>(root)
        .unwrap()
        .iter()
        .filter(|entity| app.world().get::<Block>(*entity).is_some())
        .collect::<Vec<_>>();
    assert_eq!(children, vec![entities["block-2"], entities["block-3"]]);
    assert_eq!(app.world().resource::<Assets<Mesh>>().len(), meshes);
    assert_eq!(
        app.world().resource::<Assets<StandardMaterial>>().len(),
        materials
    );
    assert!(script.component_preview().contains("컴포넌트 실행 4"));
    // One more reorder changes the actual Bevy hierarchy order without replacing its entities.
    let mut local = |_: &str, point| Ok(point);
    let mut raycast = || Ok(Vec::new());
    let changes = script
        .click(
            ClickInput {
                target: "block-1".into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::ZERO,
                hit: None,
            },
            ClickQueries {
                local_position: &mut local,
                raycast_all: &mut raycast,
            },
        )
        .unwrap();
    apply_changes(app.world_mut(), changes).unwrap();
    let children = app
        .world()
        .get::<Children>(root)
        .unwrap()
        .iter()
        .filter(|entity| app.world().get::<Block>(*entity).is_some())
        .collect::<Vec<_>>();
    assert_eq!(children, vec![entities["block-3"], entities["block-2"]]);
}
