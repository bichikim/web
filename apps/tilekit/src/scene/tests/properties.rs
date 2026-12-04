use super::*;

#[test]
fn camera_motion_leaves_unchanged_lights_and_environment_untouched() {
    let mut script = GameScript::new(
        r#"return function()
            local x, set_x = engine.create_signal(4)
            return engine.mount({
                engine.Block({occupied_size = {x=1,y=1,z=1}, on_click = function() set_x(5) end}),
                engine.PointLight({intensity = 500000}),
                engine.SceneEnvironment({fog = {density = 0.1}}),
                engine.Camera({position = function() return {x=x(),y=3,z=6} end}),
            })
        end"#
            .into(),
    )
    .unwrap();
    let mut changes = script.start_layout().unwrap();
    let mut world = World::new();
    world.init_resource::<SceneRegistry>();
    world.init_resource::<Assets<StandardMaterial>>();
    changes.scenes = script.scene_snapshot().scenes;
    apply_changes(&mut world, changes).unwrap();
    let light = world
        .query_filtered::<Entity, With<PointLight>>()
        .single(&world)
        .unwrap();
    let camera = world
        .query_filtered::<Entity, With<Camera3d>>()
        .single(&world)
        .unwrap();
    world.clear_trackers();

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
    let NodeChanges::Update(updates) = &changes.nodes else {
        panic!("expected a camera update only");
    };
    assert_eq!(updates.len(), 1);
    assert!(matches!(
        updates.values().next().unwrap().value,
        crate::script::NodeValue::Camera { .. }
    ));
    apply_changes(&mut world, changes).unwrap();

    assert_eq!(world.get::<Transform>(camera).unwrap().translation.x, 5.);
    assert!(
        !world
            .entity(light)
            .get_ref::<PointLight>()
            .unwrap()
            .is_changed()
    );
    assert!(
        !world
            .entity(camera)
            .get_ref::<DistanceFog>()
            .unwrap()
            .is_changed()
    );
    assert!(
        !world
            .get_resource_ref::<GlobalAmbientLight>()
            .unwrap()
            .is_changed()
    );
}

#[test]
fn daylight_scrub_uses_latest_request_and_disables_sun_shadows_at_night() {
    use bevy::light::CascadeShadowConfig;

    let mut script = GameScript::new(
        "return function() return engine.mount(engine.SceneEnvironment({ sun_time = 12,
            sun_shadows = true, sun_shadow_distance = 40, ambient_brightness = 100 })) end"
            .into(),
    )
    .unwrap();
    let mut changes = script.start_layout().unwrap();
    changes.scenes = script.scene_snapshot().scenes;
    let mut world = World::new();
    world.init_resource::<SceneRegistry>();
    let sun = world
        .spawn((nodes::DefaultLight::default(), DirectionalLight::default()))
        .id();
    apply_changes(&mut world, changes).unwrap();
    let direction = |world: &World| world.get::<Transform>(sun).unwrap().forward().as_vec3();
    assert!(direction(&world).y < -0.95);
    let far_bound = *world
        .get::<CascadeShadowConfig>(sun)
        .unwrap()
        .bounds
        .last()
        .unwrap();
    assert!((far_bound - 40.).abs() < 0.001);
    assert!(
        world
            .get::<DirectionalLight>(sun)
            .unwrap()
            .shadow_maps_enabled
    );
    crate::scene::set_shadows(&mut world, false);
    assert_eq!(
        world.get::<DirectionalLight>(sun).unwrap().illuminance,
        crate::script::DEFAULT_SUN_INTENSITY
    );
    assert!(
        !world
            .get::<DirectionalLight>(sun)
            .unwrap()
            .shadow_maps_enabled
    );
    crate::scene::set_preview_sun_time(&mut world, 13.);
    assert!(
        !world
            .get::<DirectionalLight>(sun)
            .unwrap()
            .shadow_maps_enabled
    );
    crate::scene::set_shadows(&mut world, true);
    assert!(
        world
            .get::<DirectionalLight>(sun)
            .unwrap()
            .shadow_maps_enabled
    );
    let requests = crate::preview::Requests::default();
    world.insert_non_send(requests.clone());
    requests.sun_time.set(Some(16.));
    requests.sun_time.set(Some(0.));
    crate::preview::apply_requests(&mut world);
    let night = world.get::<DirectionalLight>(sun).unwrap();
    assert_eq!(night.illuminance, 0.);
    assert!(!night.shadow_maps_enabled);
    assert_eq!(world.resource::<GlobalAmbientLight>().brightness, 16.);
    crate::scene::set_preview_sun_time(&mut world, 8.);
    assert!(direction(&world).x < -0.8);
    crate::scene::set_preview_sun_time(&mut world, 16.);
    assert!(direction(&world).x > 0.8);
}

#[test]
fn props_update_existing_visual_light_camera_and_guide_assets_without_rerunning_components() {
    let mut script =
        GameScript::new(include_str!("../../../assets/properties.luau").into()).unwrap();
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
            nodes: NodeChanges::Replace(script.scene_nodes()),
            ..default()
        },
    )
    .unwrap();
    app.update();
    let owner = app.world().resource::<SceneRegistry>().blocks["block-1"];
    let visual = app
        .world_mut()
        .query::<(Entity, &Visual)>()
        .iter(app.world())
        .find(|(_, visual)| visual.owner == owner)
        .unwrap()
        .0;
    let entities = app.world().resource::<SceneRegistry>().nodes.clone();
    let meshes = app.world().resource::<Assets<Mesh>>().len();
    let materials = app.world().resource::<Assets<StandardMaterial>>().len();
    let expected: [(f32, f32, f32, f32, f32, f32); 3] = [
        (1., 1.5, 45., 3000000., 6., 60.),
        (-0.5, 0.5, 90., 500000., -4., 40.),
        (0.5, 1., 0., 1000000., 4., 45.),
    ];
    for index in 0..9 {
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
        assert!(changes.spawns.is_empty());
        assert!(changes.despawns.is_empty());
        assert!(changes.moves.is_empty());
        assert_eq!(changes.models.len(), 1);
        apply_changes(app.world_mut(), changes).unwrap();
        app.update();
        let world = app.world();
        assert_eq!(world.resource::<SceneRegistry>().blocks["block-1"], owner);
        assert_eq!(world.resource::<SceneRegistry>().nodes, entities);
        let transform = world.get::<Transform>(visual).unwrap();
        let (offset, scale, rotation, intensity, camera_x, fov) = expected[index % 3];
        assert_eq!(transform.translation.x, offset);
        assert_eq!(transform.scale.x, scale);
        assert!(
            transform
                .rotation
                .abs_diff_eq(Quat::from_rotation_y(rotation.to_radians()), 0.0001)
        );
        let light = entities
            .values()
            .find_map(|entity| world.get::<PointLight>(*entity))
            .unwrap();
        assert_eq!(light.intensity, intensity);
        let camera = *entities
            .values()
            .find(|entity| world.get::<Camera>(**entity).is_some())
            .unwrap();
        assert_eq!(
            world.get::<Transform>(camera).unwrap().translation.x,
            camera_x
        );
        let Projection::Perspective(projection) = world.get::<Projection>(camera).unwrap() else {
            panic!()
        };
        assert!((projection.fov.to_degrees() - fov).abs() < 0.001);
        assert!(world.get::<Camera>(camera).unwrap().is_active);
        assert_eq!(world.resource::<Assets<Mesh>>().len(), meshes + 1);
        assert_eq!(
            world.resource::<Assets<StandardMaterial>>().len(),
            materials
        );
        assert!(script.component_preview().contains("컴포넌트 실행 4"));
    }
}

#[test]
fn scene_activation_selects_one_declared_camera_and_restores_defaults_after_unmount() {
    let mut script = GameScript::new(
        r#"return function()
        local model=engine.create_box_model({size={x=1,y=1,z=1},color={r=1,g=1,b=1}})
        local room=engine.create_scene()
        local intensity,set_intensity=engine.create_signal(2000)
        engine.mount({engine.point_light({intensity=1000}),engine.camera({}),
            engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
                set_intensity(3000)
                room.activate()
            end})})
        return engine.mount({
            engine.point_light({intensity=intensity}),engine.camera({}),
            engine.SceneEnvironment({sun_intensity=400,sun_shadows=true,ambient_brightness=32,
                fog={color={r=0.1,g=0.2,b=0.3},density=0.12}}),
            engine.SpotLight({position={x=1,y=3,z=0},target={x=1,y=0,z=0},
                intensity=12000,inner_angle=15,outer_angle=35,shadows=true}),
        },{scene=room})
    end"#
            .into(),
    )
    .unwrap();
    let blocks = script.spawn().unwrap();
    let mut world = World::new();
    world.insert_resource(Assets::<Mesh>::default());
    world.insert_resource(Assets::<StandardMaterial>::default());
    world.init_resource::<SceneRegistry>();
    let fallback = world
        .spawn((nodes::DefaultCamera, Camera3d::default()))
        .id();
    let sunlight = world
        .spawn((nodes::DefaultLight::default(), DirectionalLight::default()))
        .id();
    apply_changes(
        &mut world,
        WorldChanges {
            scenes: script.scene_snapshot().scenes,
            spawns: blocks,
            nodes: NodeChanges::Replace(script.scene_nodes()),
            ..default()
        },
    )
    .unwrap();
    assert!(!world.get::<Camera>(fallback).unwrap().is_active);
    assert_eq!(
        world.get::<DirectionalLight>(sunlight).unwrap().illuminance,
        8000.
    );
    assert_eq!(world.resource::<GlobalAmbientLight>().brightness, 80.);
    assert_eq!(world.query::<&DistanceFog>().iter(&world).count(), 0);
    let inactive_spot = world.query::<&SpotLight>().single(&world).unwrap();
    assert_eq!(inactive_spot.intensity, 0.);
    assert!(!inactive_spot.shadow_maps_enabled);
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
    assert!(matches!(&changes.nodes, NodeChanges::Update(updates) if updates.len() == 1));
    apply_changes(&mut world, changes).unwrap();
    assert_eq!(
        world
            .query::<&Camera>()
            .iter(&world)
            .filter(|camera| camera.is_active)
            .count(),
        1
    );
    let intensity = world
        .query::<&PointLight>()
        .iter(&world)
        .map(|light| light.intensity)
        .sum::<f32>();
    assert_eq!(intensity, 3000.);
    assert_eq!(world.resource::<GlobalAmbientLight>().brightness, 32.);
    let sun = world.get::<DirectionalLight>(sunlight).unwrap();
    assert_eq!(sun.illuminance, 400.);
    assert!(sun.shadow_maps_enabled);
    let fog = world.query::<&DistanceFog>().single(&world).unwrap();
    assert!(matches!(fog.falloff, FogFalloff::ExponentialSquared { density } if density == 0.12));
    let (spot, transform) = world
        .query::<(&SpotLight, &Transform)>()
        .single(&world)
        .unwrap();
    assert_eq!(spot.intensity, 12000.);
    assert_eq!(spot.outer_angle, 35_f32.to_radians());
    assert!(spot.shadow_maps_enabled);
    assert!(
        transform
            .forward()
            .as_vec3()
            .abs_diff_eq(Vec3::NEG_Y, 0.00001)
    );
    apply_changes(
        &mut world,
        WorldChanges {
            nodes: NodeChanges::Replace(Vec::new()),
            ..default()
        },
    )
    .unwrap();
    assert!(world.get::<Camera>(fallback).unwrap().is_active);
    assert_eq!(
        world.get::<DirectionalLight>(sunlight).unwrap().illuminance,
        8000.
    );
    assert!(world.resource::<SceneRegistry>().nodes.is_empty());
    assert_eq!(world.resource::<GlobalAmbientLight>().brightness, 80.);
    assert_eq!(world.query::<&DistanceFog>().iter(&world).count(), 0);
}

#[test]
fn grouped_props_move_existing_entities_and_keep_the_occupancy_overlay_shape() {
    let mut script = GameScript::new(include_str!("../../../assets/group.luau").into()).unwrap();
    let blocks = script.spawn().unwrap();
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>()
        .init_resource::<crate::preview::Settings>();
    let world = app.world_mut();
    apply_changes(
        world,
        WorldChanges {
            scenes: script.scene_snapshot().scenes,
            spawns: blocks,
            nodes: NodeChanges::Replace(script.scene_nodes()),
            ..default()
        },
    )
    .unwrap();
    let entities = world.resource::<SceneRegistry>().blocks.clone();
    let nodes = world.resource::<SceneRegistry>().nodes.clone();
    let overlay = world
        .query::<(Entity, &ChildOf, &crate::preview::Layer)>()
        .iter(world)
        .find(|(_, parent, layer)| {
            parent.parent() == entities["block-2"] && **layer == crate::preview::Layer::Occupancy
        })
        .unwrap()
        .0;
    let mesh = world.get::<Mesh3d>(overlay).unwrap().0.clone();
    let max_x = |world: &World| {
        let attribute = world
            .resource::<Assets<Mesh>>()
            .get(&mesh)
            .unwrap()
            .attribute(Mesh::ATTRIBUTE_POSITION);
        let Some(bevy::mesh::VertexAttributeValues::Float32x3(vertices)) = attribute else {
            panic!("missing overlay vertices")
        };
        vertices.iter().map(|vertex| vertex[0]).fold(0., f32::max)
    };
    assert_eq!(max_x(world), 2.);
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
    apply_changes(world, changes).unwrap();
    assert_eq!(world.resource::<SceneRegistry>().blocks, entities);
    assert_eq!(world.resource::<SceneRegistry>().nodes, nodes);
    assert_eq!(world.get::<Mesh3d>(overlay).unwrap().0, mesh);
    assert_eq!(max_x(world), 2.);
    assert_eq!(
        world
            .get::<Transform>(entities["block-2"])
            .unwrap()
            .translation,
        Vec3::new(4., 0., 0.)
    );
    let visual = world
        .get::<Children>(entities["block-1"])
        .unwrap()
        .iter()
        .find(|entity| world.get::<PrimaryVisual>(*entity).is_some())
        .unwrap();
    assert!(
        world
            .get::<Transform>(visual)
            .unwrap()
            .rotation
            .abs_diff_eq(Quat::from_rotation_y(std::f32::consts::FRAC_PI_2), 0.0001,)
    );
    let light = nodes
        .values()
        .find(|entity| world.get::<PointLight>(**entity).is_some())
        .unwrap();
    assert_eq!(
        world.get::<Transform>(*light).unwrap().translation,
        Vec3::new(5., 4., 3.)
    );
}
