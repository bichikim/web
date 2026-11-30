use super::*;

#[test]
fn ground_and_water_are_culled_by_the_camera_while_their_chunks_stay_loaded() {
    use bevy::camera::{CameraProjection, primitives::Frustum, visibility::VisibilityPlugin};

    let mut script = GameScript::new(
        r#"return function()
        local terrain=engine.create_box_model({size={x=16,y=0.25,z=16},color={r=1,g=1,b=1}})
        return engine.mount({
            engine.Block({model=terrain,cell={x=0,y=-1,z=0},model_offset={x=8,z=8},
                occupied_size={x=16,y=1,z=16}}),
            engine.Block({model=terrain,cell={x=48,y=-1,z=0},model_offset={x=8,z=8},
                collidable=false,occupied_cells={{x=0,y=0,z=0}}}),
        })
    end"#
            .into(),
    )
    .unwrap();
    let mut app = App::new();
    app.add_plugins((TransformPlugin, VisibilityPlugin))
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<bevy::mesh::skinning::SkinnedMeshInverseBindposes>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    let mut layout = script.start_layout().unwrap();
    layout.scenes = vec![crate::script::SceneId::DEFAULT];
    apply_changes(app.world_mut(), layout).unwrap();

    let camera = app.world_mut().spawn(Camera3d::default()).id();
    for (x, expected) in [(8., [true, false]), (56., [false, true])] {
        let transform = Transform::from_xyz(x, 15., 16.).looking_at(Vec3::new(x, 0., 8.), Vec3::Y);
        let frustum: Frustum = PerspectiveProjection::default().compute_frustum(&transform.into());
        app.world_mut()
            .entity_mut(camera)
            .insert((transform, frustum));
        app.update();
        let world = app.world_mut();
        let blocks = &world.resource::<SceneRegistry>().blocks;
        let owners = [blocks["block-1"], blocks["block-2"]];
        let mut visible = world.query::<(&Visual, &ViewVisibility)>();
        assert_eq!(
            owners.map(|owner| visible
                .iter(world)
                .find(|(visual, _)| visual.owner == owner)
                .unwrap()
                .1
                .get()),
            expected
        );
    }
}

#[test]
fn rendering_shares_geometry_but_keeps_instance_materials_and_logical_origins_separate() {
    let mut script = GameScript::new(r#"return function()
            local model=engine.create_box_model({size={x=3,y=2,z=1},color={r=0,g=0,b=1}})
            local definition={model=model,model_offset={x=0.5,y=1,z=0.5},model_scale={x=2,y=1.5,z=0.5},model_rotation={y=90},occupied_cells={{x=0,y=0,z=0}}}
            local parent=engine.create_block(definition)
            engine.default_scene.spawn(parent,{cell={x=10,y=0,z=0}})
            engine.default_scene.spawn(engine.create_block(definition),{parent=parent,cell={x=2,y=0,z=0}})
        end"#.into()).unwrap();
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    apply_changes(
        app.world_mut(),
        WorldChanges {
            scenes: vec![crate::script::SceneId::DEFAULT],
            spawns: script.spawn().unwrap(),
            ..default()
        },
    )
    .unwrap();
    app.update();
    let world = app.world_mut();
    let first = world.resource::<SceneRegistry>().blocks["block-1"];
    let second = world.resource::<SceneRegistry>().blocks["block-2"];
    assert_eq!(world.get::<ChildOf>(second).unwrap().parent(), first);
    assert_eq!(
        world.get::<GlobalTransform>(second).unwrap().translation(),
        Vec3::new(12.0, 0.0, 0.0)
    );
    let visuals = world
        .query::<(&Visual, &Mesh3d, &GlobalTransform)>()
        .iter(world)
        .map(|(visual, mesh, transform)| (visual.owner, mesh.0.clone(), transform.translation()))
        .collect::<Vec<_>>();
    assert_eq!(visuals.len(), 2);
    assert_eq!(visuals[0].1, visuals[1].1);
    let child_visual = visuals.iter().find(|visual| visual.0 == second).unwrap();
    assert_eq!(child_visual.2, Vec3::new(12.5, 1.0, 0.5));
    let transformed = world
        .query::<(&Visual, &GlobalTransform)>()
        .iter(world)
        .find(|(visual, _)| visual.owner == second)
        .unwrap()
        .1;
    assert!(
        transformed
            .transform_point(Vec3::X)
            .abs_diff_eq(Vec3::new(12.5, 1.0, -1.5), 0.00001)
    );
    assert!(
        transformed
            .transform_point(Vec3::Y)
            .abs_diff_eq(Vec3::new(12.5, 2.5, 0.5), 0.00001)
    );

    let first_material = world.get::<Block>(first).unwrap().material.clone();
    let second_material = world.get::<Block>(second).unwrap().material.clone();
    assert_ne!(first_material, second_material);
    apply_changes(
        world,
        WorldChanges {
            spawns: Vec::new(),
            colors: vec![crate::script::ColorChange {
                target: "block-2".into(),
                color: [1.0, 0.0, 0.0],
            }],
            ..default()
        },
    )
    .unwrap();
    let materials = world.resource::<Assets<StandardMaterial>>();
    assert_eq!(
        materials.get(&first_material).unwrap().base_color,
        Color::srgb(0.0, 0.0, 1.0)
    );
    assert_eq!(
        materials.get(&second_material).unwrap().base_color,
        Color::srgb(1.0, 0.0, 0.0)
    );
}
#[test]
fn activation_switches_scene_roots_camera_and_overlay_ancestry() {
    let mut script = GameScript::new(
        r#"return function()
            local model=engine.create_box_model({size={x=1,y=1,z=1},color={r=0,g=0,b=1}})
            local definition={model=model,occupied_cells={{x=0,y=0,z=0}}}
            local room=engine.create_scene()
            engine.default_scene.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
            room.spawn(engine.create_block(definition),{cell={x=10,y=0,z=0}})
        end"#
            .into(),
    )
    .unwrap();
    let blocks = script.spawn().unwrap();
    let snapshot = script.scene_snapshot();
    let mut world = World::new();
    world.insert_resource(Assets::<Mesh>::default());
    world.insert_resource(Assets::<StandardMaterial>::default());
    world.init_resource::<SceneRegistry>();
    world.insert_resource(crate::preview::Settings::default());
    let camera = world
        .spawn((Camera3d::default(), Transform::default()))
        .id();
    apply_changes(
        &mut world,
        WorldChanges {
            scenes: snapshot.scenes.clone(),
            spawns: blocks,
            ..default()
        },
    )
    .unwrap();
    let home = world.resource::<SceneRegistry>().scenes[&snapshot.active];
    let room = world.resource::<SceneRegistry>().scenes[&snapshot.scenes[1]];
    assert_eq!(
        *world.get::<Visibility>(home).unwrap(),
        Visibility::Inherited
    );
    assert_eq!(*world.get::<Visibility>(room).unwrap(), Visibility::Hidden);
    let grid_parents = world
        .query::<(&crate::preview::Layer, &ChildOf)>()
        .iter(&world)
        .filter(|(layer, _)| **layer == crate::preview::Layer::Grid)
        .map(|(_, parent)| parent.parent())
        .collect::<Vec<_>>();
    assert_eq!(grid_parents, vec![home, room]);
    crate::preview::set_settings(&mut world, crate::preview::Settings::default());
    assert_eq!(*world.get::<Visibility>(room).unwrap(), Visibility::Hidden);
    for (id, root) in [("block-1", home), ("block-2", room)] {
        let entity = world.resource::<SceneRegistry>().blocks[id];
        assert_eq!(world.get::<ChildOf>(entity).unwrap().parent(), root);
    }
    apply_changes(
        &mut world,
        WorldChanges {
            active_scene: Some(snapshot.scenes[1]),
            ..default()
        },
    )
    .unwrap();
    assert_eq!(*world.get::<Visibility>(home).unwrap(), Visibility::Hidden);
    assert_eq!(
        *world.get::<Visibility>(room).unwrap(),
        Visibility::Inherited
    );
    assert_eq!(
        *world.get::<Transform>(camera).unwrap(),
        camera_transform(Vec3::new(10., 0., 0.))
    );
    assert_eq!(world.resource::<SceneRegistry>().blocks.len(), 2);
    apply_changes(
        &mut world,
        WorldChanges {
            active_scene: Some(snapshot.active),
            ..default()
        },
    )
    .unwrap();
    assert_eq!(
        *world.get::<Visibility>(home).unwrap(),
        Visibility::Inherited
    );
    assert_eq!(*world.get::<Visibility>(room).unwrap(), Visibility::Hidden);
}
