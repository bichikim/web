use super::*;

#[test]
fn distant_mesh_uses_the_resolved_group_origin() {
    let mut script =
        GameScript::new(include_str!("../../../browser/fixtures/distant-mesh.luau").into())
            .unwrap();
    let mut changes = script.start_layout().unwrap();
    changes.scenes = script.scene_snapshot().scenes;
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    apply_changes(app.world_mut(), changes).unwrap();
    app.update();
    let world = app.world_mut();
    let (_, actual) = world
        .query::<(&Visual, &GlobalTransform)>()
        .single(world)
        .unwrap();
    let expected = Vec3::new(0., 0., -900000.);
    assert!(
        actual.translation().abs_diff_eq(expected, 0.002),
        "{:?} != {expected:?}",
        actual.translation()
    );
}

#[test]
fn grouped_mesh_preserves_nonuniform_scale_composed_with_child_rotation() {
    let mut script = GameScript::new(
        r#"return function()
        local model = engine.create_box_model({size={x=1,y=1,z=1}, color={r=1,g=0,b=0}})
        return engine.mount(engine.Block({
            cell={x=2,y=0,z=0}, occupied_cells={{x=0,y=0,z=0}},
            children=engine.Group({
                scale={x=2},
                children=engine.Mesh({model=model, offset={x=0.5}, rotation={z=45}}),
            }),
        }))
    end"#
            .into(),
    )
    .unwrap();
    let mut changes = script.start_layout().unwrap();
    changes.scenes = script.scene_snapshot().scenes;
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    apply_changes(app.world_mut(), changes).unwrap();
    app.update();

    let world = app.world_mut();
    let (_, actual) = world
        .query::<(&Visual, &GlobalTransform)>()
        .single(world)
        .unwrap();
    let parent = Transform::from_xyz(2., 0., 0.).compute_affine();
    let group = Transform::from_scale(Vec3::new(2., 1., 1.)).compute_affine();
    let mesh = Transform::from_xyz(0.5, 0., 0.)
        .with_rotation(Quat::from_rotation_z(45f32.to_radians()))
        .compute_affine();
    let expected = parent * group * mesh;
    for point in [Vec3::ZERO, Vec3::X, Vec3::Y] {
        let actual_point = actual.transform_point(point);
        let expected_point = expected.transform_point3(point);
        assert!(
            actual_point.abs_diff_eq(expected_point, 0.00001),
            "{point:?}: {actual_point:?} != {expected_point:?}"
        );
    }
}

#[test]
fn managed_mesh_is_recreated_when_its_block_is_replaced_in_the_same_flush() {
    let mut script =
        GameScript::new(include_str!("../../../browser/fixtures/mesh-replacement.luau").into())
            .unwrap();
    let mut initial = script.start_layout().unwrap();
    initial.scenes = script.scene_snapshot().scenes;
    let mesh_id = initial.nodes.as_ref().unwrap()[0].id;
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    apply_changes(app.world_mut(), initial).unwrap();
    let old_mesh = app.world().resource::<SceneRegistry>().nodes[&mesh_id];
    let old_group = app.world().get::<ChildOf>(old_mesh).unwrap().parent();
    let changes = script
        .click(
            ClickInput {
                target: "block-1".into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::ZERO,
                hit: None,
            },
            ClickQueries {
                local_position: &mut |_, point| Ok(point),
                raycast_all: &mut || Ok(Vec::new()),
            },
        )
        .unwrap();
    assert!(changes.despawns.contains(&"block-2".into()));
    assert!(changes.spawns.iter().any(|block| block.id == "block-2"));
    apply_changes(app.world_mut(), changes).unwrap();
    let world = app.world();
    let registry = world.resource::<SceneRegistry>();
    let new_mesh = registry.nodes[&mesh_id];
    assert!(world.get_entity(old_mesh).is_err());
    assert!(world.get_entity(old_group).is_err());
    let new_group = world.get::<ChildOf>(new_mesh).unwrap().parent();
    assert_eq!(
        world.get::<ChildOf>(new_group).unwrap().parent(),
        registry.blocks["block-2"]
    );
    assert_eq!(
        world.get::<Visual>(new_mesh).unwrap().owner,
        registry.blocks["block-2"]
    );
    assert_eq!(world.get::<Transform>(new_mesh).unwrap().translation.x, 1.5);
}

#[test]
fn nested_mesh_tweens_keep_entities_bounded_through_completion() {
    use std::time::Instant;

    for (count, depth, limit) in [
        (1, 1, None),
        (1, 8, None),
        (15, 1, None),
        (15, 8, None),
        (15, 30, None),
        (16, 1, None),
        (1, 31, Some("깊이를 초과")),
    ] {
        let mut script = GameScript::new(format!(
                r#"return function()
                    local model = engine.create_box_model({{size={{x=1,y=1,z=1}},color={{r=1,g=0,b=0}}}})
                    local Root = engine.component(function()
                        local parts, starts = {{}}, {{}}
                        for index=1,{count} do
                            local progress, play = engine.create_tween(0)
                            starts[index] = play
                            parts[index] = engine.Mesh({{
                                model=model, rotation={{z=45}},
                                offset=function() return {{x=progress()}} end,
                            }})
                        end
                        for _=1,{depth} do
                            parts = engine.Group({{scale={{x=1.05}},children=parts}})
                        end
                        engine.on_mount(function()
                            for _, play in starts do play(1, 2) end
                        end)
                        return engine.Block({{occupied_cells={{{{x=0,y=0,z=0}}}},children=parts}})
                    end)
                    return engine.mount(Root())
                end"#
            )).unwrap();
        let initial = script.start_layout();
        if let Some(limit) = limit {
            assert!(initial.unwrap_err().contains(limit));
            continue;
        }
        let mut initial = initial.unwrap();
        initial.scenes = script.scene_snapshot().scenes;
        let mut app = App::new();
        app.add_plugins(TransformPlugin)
            .insert_resource(Assets::<Mesh>::default())
            .insert_resource(Assets::<StandardMaterial>::default())
            .init_resource::<SceneRegistry>();
        apply_changes(app.world_mut(), initial).unwrap();
        app.update();
        let entities = app.world().entities().count_spawned();
        let world = app.world_mut();
        let parents = world
            .query::<(&Visual, &ChildOf)>()
            .iter(world)
            .map(|(_, parent)| parent.parent())
            .collect::<std::collections::BTreeSet<_>>();
        assert_eq!(parents.len(), 1, "all meshes use the same group leaf");
        let start = Instant::now();
        for _ in 0..128 {
            script.tick_tweens(1. / 64.).unwrap();
            assert!(script.has_pending_frame());
            let changes = script.flush_frame().unwrap();
            assert_eq!(changes.nodes.as_ref().unwrap().len(), count);
            apply_changes(app.world_mut(), changes).unwrap();
            app.update();
            assert_eq!(app.world().entities().count_spawned(), entities);
        }
        let average = start.elapsed().as_secs_f64() * 1_000_000. / 128.;
        println!(
            "meshes={count} group_depth={depth} entities={entities} mean_tick_us={average:.1}"
        );
        script.tick_tweens(1. / 64.).unwrap();
        assert!(!script.has_pending_frame());
        let world = app.world_mut();
        let position = 1.05_f32.powi(depth);
        assert_eq!(world.query::<&Visual>().iter(world).count(), count);
        for (_, transform) in world.query::<(&Visual, &GlobalTransform)>().iter(world) {
            assert!((transform.translation().x - position).abs() < 0.00001);
        }
    }
}

#[test]
fn shared_group_lives_until_its_last_mesh_leaves_and_equal_groups_stay_distinct() {
    let mut script = GameScript::new(r#"return function()
        local model = engine.create_box_model({size={x=1,y=1,z=1},color={r=1,g=0,b=0}})
        local Root = engine.component(function()
            local stage, set_stage = engine.create_signal(0)
            return engine.Block({
                occupied_cells={{x=0,y=0,z=0}},
                on_click=function() set_stage((stage()+1)%3) end,
                children=engine.Group({
                    position=function() return {y=stage()} end,
                    children={
                        engine.Group({scale={x=2}, children={
                            engine.when(function() return stage()==0 end, engine.Mesh({model=model,offset={x=1}})),
                            engine.when(function() return stage()<2 end, engine.Mesh({model=model,offset={x=2}})),
                        }}),
                        engine.Group({scale={x=2}, children=engine.Mesh({model=model,offset={x=3}})}),
                    },
                }),
            })
        end)
        return engine.mount(Root())
    end"#.into()).unwrap();
    let mut changes = script.start_layout().unwrap();
    changes.scenes = script.scene_snapshot().scenes;
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    apply_changes(app.world_mut(), changes).unwrap();

    let meshes = |world: &mut World| {
        world
            .query::<(Entity, &Visual, &Transform, &ChildOf)>()
            .iter(world)
            .map(|(entity, _, pose, parent)| (pose.translation.x as u8, (entity, parent.parent())))
            .collect::<BTreeMap<_, _>>()
    };
    let click = |app: &mut App, script: &mut GameScript| {
        let changes = script
            .click(
                ClickInput {
                    target: "block-1".into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                ClickQueries {
                    local_position: &mut |_, point| Ok(point),
                    raycast_all: &mut || Ok(Vec::new()),
                },
            )
            .unwrap();
        apply_changes(app.world_mut(), changes).unwrap();
    };
    let initial = meshes(app.world_mut());
    let group = initial[&1].1;
    let parent_of = |world: &World, entity| world.get::<ChildOf>(entity).unwrap().parent();
    let common_parent = parent_of(app.world(), group);
    assert_eq!(initial[&2].1, group);
    assert_ne!(initial[&3].1, group);
    assert_eq!(parent_of(app.world(), initial[&3].1), common_parent);

    click(&mut app, &mut script);
    assert_eq!(
        meshes(app.world_mut()),
        BTreeMap::from([(2, initial[&2]), (3, initial[&3])])
    );
    click(&mut app, &mut script);
    assert_eq!(meshes(app.world_mut()), BTreeMap::from([(3, initial[&3])]));
    assert!(app.world().get_entity(group).is_err());
    assert_eq!(
        app.world()
            .get::<Transform>(common_parent)
            .unwrap()
            .translation
            .y,
        2.
    );
    click(&mut app, &mut script);
    let restored = meshes(app.world_mut());
    assert_eq!(restored[&1].1, restored[&2].1);
    assert_ne!(restored[&1].1, group);
    assert_eq!(parent_of(app.world(), restored[&1].1), common_parent);
    assert_eq!(restored[&3], initial[&3]);
}

#[test]
fn every_child_mesh_routes_to_its_block_and_the_animation_keeps_scene_identity() {
    use bevy::{
        camera::NormalizedRenderTarget,
        picking::{
            backend::HitData,
            pointer::{Location, PointerButton, PointerId},
        },
    };

    let mut script = GameScript::new(include_str!("../../../assets/mesh.luau").into()).unwrap();
    let mut initial = script.start_layout().unwrap();
    assert!(initial.spawns[0].definition.model.is_none());
    initial.scenes = script.scene_snapshot().scenes;
    let handles = initial
        .nodes
        .as_ref()
        .unwrap()
        .iter()
        .map(|node| node.id)
        .collect::<Vec<_>>();
    let script = std::rc::Rc::new(std::cell::RefCell::new(script));
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .insert_non_send(script.clone())
        .init_resource::<SceneRegistry>()
        .init_resource::<RayMap>();
    apply_changes(app.world_mut(), initial).unwrap();
    let registry = app.world().resource::<SceneRegistry>();
    let owner = registry.blocks["block-1"];
    let meshes = handles
        .iter()
        .map(|id| registry.nodes[id])
        .collect::<Vec<_>>();
    let [base, arm, indicator] = meshes[..] else {
        panic!("expected three meshes")
    };
    for &entity in &meshes {
        assert_eq!(app.world().get::<Visual>(entity).unwrap().owner, owner);
    }
    let original = app.world().get::<Mesh3d>(indicator).unwrap().0.clone();
    let camera = app.world_mut().spawn_empty().id();
    let click = |world: &mut World, target| {
        world.trigger(Pointer::new(
            PointerId::Mouse,
            Location {
                target: NormalizedRenderTarget::None {
                    width: 960,
                    height: 600,
                },
                position: Vec2::ZERO,
            },
            Click {
                button: PointerButton::Primary,
                hit: HitData::new(camera, 1., None, None),
                duration: std::time::Duration::ZERO,
                count: 1,
            },
            target,
        ));
        flush_script(world);
    };
    let advance = |app: &mut App, duration| {
        script.borrow().tick_tweens(duration).unwrap();
        let changes = script.borrow_mut().flush_frame().unwrap();
        assert!(
            changes.moves.is_empty() && changes.spawns.is_empty() && changes.despawns.is_empty()
        );
        apply_changes(app.world_mut(), changes).unwrap();
        app.update();
    };
    let transform = |world: &World, entity| *world.get::<Transform>(entity).unwrap();

    click(app.world_mut(), arm);
    advance(&mut app, 0.225);
    let middle = transform(app.world(), arm);
    assert!((middle.translation.x - 0.65625).abs() < 0.00001);
    assert!(middle.scale.x > 1. && middle.scale.y < 1.);
    assert_ne!(middle.rotation, Quat::IDENTITY);
    assert_eq!(app.world().get::<Mesh3d>(indicator).unwrap().0, original);
    advance(&mut app, 0.3);
    assert_ne!(app.world().get::<Mesh3d>(indicator).unwrap().0, original);
    let before_reversal = transform(app.world(), arm);
    click(app.world_mut(), indicator);
    assert_eq!(transform(app.world(), arm), before_reversal);
    advance(&mut app, 0.225);
    assert!(transform(app.world(), arm).translation.x < before_reversal.translation.x);
    advance(&mut app, 0.9);
    assert_eq!(transform(app.world(), arm).translation.x, 0.5);
    assert_eq!(app.world().get::<Mesh3d>(indicator).unwrap().0, original);
    assert_eq!(
        transform(app.world(), base).translation,
        Vec3::new(0.5, 0.2, 0.5)
    );
    assert_eq!(transform(app.world(), owner).translation, Vec3::ZERO);
    assert!(
        script
            .borrow()
            .component_preview()
            .contains("컴포넌트 실행 1 · 블록 1 · 구독 1")
    );
    script.borrow().tick_tweens(0.225).unwrap();
    assert!(!script.borrow().has_pending_frame());
}
