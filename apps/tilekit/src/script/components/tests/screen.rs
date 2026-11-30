use super::*;

fn dispatch(script: &mut GameScript, action: Action) {
    script.queue_action(action);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
}

fn town_actor(nodes: &[SceneNode], model_name: &str) -> String {
    nodes
        .iter()
        .find_map(|node| match &node.value {
            NodeValue::Mesh { model, .. }
                if matches!(&model.geometry, ModelGeometry::Gltf(path) if path.ends_with(model_name)) =>
            {
                node.parent.clone()
            }
            _ => None,
        })
        .unwrap()
}

#[test]
fn the_town_camera_looks_inside_the_streamed_ground_at_every_screen_corner() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    let change = script.start_layout().unwrap();
    let camera = change
        .nodes
        .unwrap()
        .into_iter()
        .find(|node| {
            node.scene == SceneId::DEFAULT
                && matches!(node.value, NodeValue::Camera { active: true, .. })
        })
        .unwrap();
    let NodeValue::Camera {
        target,
        fov,
        max_horizontal_fov,
        ..
    } = camera.value
    else {
        unreachable!()
    };
    let view = Transform::from_translation(camera.position).looking_at(target, Vec3::Y);
    let player = Vec3::new(6., 0., 7.);
    for aspect in [0.46_f32, 1.6, 16. / 9., 21. / 9., 32. / 9.] {
        let half_width = ((fov.to_radians() / 2.).tan() * aspect)
            .min((max_horizontal_fov.unwrap().to_radians() / 2.).tan());
        let half_height = half_width / aspect;
        for x in [-1., 1.] {
            for y in [-1., 1.] {
                let ray = *view.forward()
                    + *view.right() * (x * half_width)
                    + *view.up() * (y * half_height);
                assert!(ray.y < 0.);
                let ground = camera.position + ray * ((-0.525 - camera.position.y) / ray.y);
                let relative = ground - player;
                // The protected area starts at the destination, which can be one cell ahead of the pose.
                assert!(
                    relative.x.abs() < 12. && relative.z.abs() < 12.,
                    "aspect {aspect} sees ground beyond the window: {relative:?}"
                );
            }
        }
    }
}

#[test]
fn a_forest_resident_starts_patrolling_when_its_chunk_is_nearby() {
    let source = include_str!("../../../../assets/town.luau").replace(
        "cell = vec(6, 0, 7), heading",
        "cell = vec(26, 0, 43), heading",
    );
    let mut script = GameScript::new(source).unwrap();
    script.start_layout().unwrap();
    let first = GridCell { x: 28, y: 0, z: 43 };
    let resident = script.state.borrow().occupied[&(SceneId::DEFAULT, first)].clone();
    tick_town(&mut script, 0.46);
    assert_eq!(
        script.state.borrow().placements[&resident].world_cell,
        GridCell { x: 28, y: 0, z: 44 }
    );
}

fn town_limb_pitches(nodes: &[SceneNode], actor: &str, suffix: &str) -> Vec<f32> {
    nodes
        .iter()
        .filter_map(|node| match &node.value {
            NodeValue::Mesh { model, groups, .. }
                if node.parent.as_deref() == Some(actor)
                    && matches!(&model.geometry, ModelGeometry::Gltf(path) if path.ends_with(suffix)) =>
            {
                Some(groups.last().unwrap().transform.rotation.to_euler(EulerRot::ZYX).2)
            }
            _ => None,
        })
        .collect()
}

fn tick_town(script: &mut GameScript, seconds: f64) -> WorldChanges {
    script.tick_tweens(seconds).unwrap();
    script.flush_frame().unwrap()
}

fn advance_town_until(script: &mut GameScript, ready: impl Fn(&GameScript) -> bool) {
    for _ in 0..64 {
        if ready(script) {
            return;
        }
        tick_town(script, 0.05);
    }
    panic!(
        "town did not reach the expected state: {}",
        script.example_preview()
    );
}

#[test]
fn town_mounts_baked_voxel_assets_and_keeps_dialogue_and_movement() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    let nodes = initial.nodes.as_deref().unwrap();
    let player = town_actor(nodes, "/player.glb");
    let paths = initial
        .spawns
        .iter()
        .filter_map(|block| block.definition.model.as_ref())
        .chain(nodes.iter().filter_map(|node| match &node.value {
            NodeValue::Mesh { model, .. } => Some(model),
            _ => None,
        }))
        .filter_map(|model| match &model.geometry {
            ModelGeometry::Gltf(path) => Some(path.as_ref()),
            ModelGeometry::Terrain(_) => None,
            _ => panic!("town visuals must use voxel models or generated terrain"),
        })
        .collect::<BTreeSet<_>>();
    for landmark in [
        "village-northwest",
        "village-northeast",
        "village-southwest",
        "beacon",
        "tree",
        "tree-medium",
        "tree-distant",
        "creek",
        "creek-current",
    ] {
        assert!(
            paths.contains(format!("models/voxel/town/{landmark}.glb").as_str()),
            "missing {landmark}"
        );
    }
    assert!(
        paths
            .iter()
            .all(|path| path.starts_with("models/voxel/town/"))
    );
    for (x, z) in [(1, 1), (17, 1), (1, 17), (17, 17)] {
        assert!(
            initial
                .spawns
                .iter()
                .any(|block| block.world_cell == (GridCell { x, y: -1, z })
                    && matches!(
                        &block.definition.model.as_ref().map(|model| &model.geometry),
                        Some(ModelGeometry::Terrain(_))
                    ))
        );
    }
    assert_eq!(town_limb_pitches(nodes, &player, "/leg.glb"), [0., 0.]);
    assert_eq!(script.example_preview(), "위치 (6, 7)");

    advance_town_until(&mut script, |script| {
        script.example_preview().contains("나리에게 말 걸기")
    });
    dispatch(&mut script, Action::Interact);
    assert!(
        script.screen.view.is_none(),
        "let the resident finish the current step"
    );
    advance_town_until(&mut script, |script| script.screen.view.is_some());
    assert_eq!(script.screen.view.as_ref().unwrap().title, "나리");
    dispatch(&mut script, Action::Interact);
    assert!(
        script
            .screen
            .view
            .as_ref()
            .unwrap()
            .text
            .contains("동쪽 길 끝")
    );
    dispatch(&mut script, Action::Interact);
    assert!(script.screen.view.is_none());
    dispatch(&mut script, Action::Up);
    let walking = tick_town(&mut script, 0.05).nodes.unwrap();
    let pitches = town_limb_pitches(&walking, &player, "/leg.glb");
    assert!(pitches[0] < -0.4 && pitches[1] > 0.4, "{pitches:?}");
    let arm_pitch = town_limb_pitches(&walking, &player, "/player-arm.glb");
    assert!(arm_pitch[0] > 0.25 && arm_pitch[1] < -0.25, "{arm_pitch:?}");
    let stopped = tick_town(&mut script, 0.11).nodes.unwrap();
    assert_eq!(town_limb_pitches(&stopped, &player, "/leg.glb"), [0., 0.]);
    assert_eq!(
        town_limb_pitches(&stopped, &player, "/player-arm.glb"),
        [0., 0.]
    );
    assert_eq!(script.example_preview(), "위치 (6, 6) · 안내판 읽기");
    dispatch(&mut script, Action::Down);
    let returning = tick_town(&mut script, 0.05).nodes.unwrap();
    let pitches = town_limb_pitches(&returning, &player, "/leg.glb");
    assert!(pitches[0] > 0.4 && pitches[1] < -0.4, "{pitches:?}");
}

fn town_bent_grass(script: &GameScript) -> BTreeSet<(i32, i32)> {
    let state = script.state.borrow();
    state
        .nodes
        .layout
        .iter()
        .filter_map(|node| {
            let NodeValue::Mesh {
                model,
                motion,
                transform,
                ..
            } = &node.value
            else {
                return None;
            };
            let ModelGeometry::Gltf(path) = &model.geometry else {
                return None;
            };
            if path.ends_with("/grass-tip.glb")
                && let Some(motion) = motion
            {
                assert_eq!(motion.mode, MeshMotionMode::Once);
                if motion.rotation == Vec3::ZERO {
                    return None;
                }
                let tile = state.placements[node.parent.as_ref().unwrap()].world_cell;
                Some((
                    tile.x + transform.translation.x.floor() as i32,
                    tile.z + transform.translation.z.floor() as i32,
                ))
            } else {
                None
            }
        })
        .collect::<BTreeSet<_>>()
}

#[test]
fn a_resident_bends_grass_without_player_input_and_releases_the_previous_tile() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert!(town_bent_grass(&script).is_empty());

    advance_town_until(&mut script, |script| {
        town_bent_grass(script).contains(&(7, 8))
    });
    assert!(!town_bent_grass(&script).contains(&(6, 8)));
    advance_town_until(&mut script, |script| {
        town_bent_grass(script).contains(&(7, 9))
    });
    assert!(!town_bent_grass(&script).contains(&(7, 8)));
    assert!(script.example_preview().starts_with("위치 (6, 7)"));
}

#[test]
fn town_streams_chunks_to_the_far_coast_and_restores_the_route_home() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    let initial = script.start_layout().unwrap();
    let player = town_actor(initial.nodes.as_deref().unwrap(), "/player.glb");
    let at = |x, y, z| (SceneId::DEFAULT, GridCell { x, y, z });
    let step = |script: &mut GameScript, action, x, z| {
        script.queue_action(action);
        script
            .dispatch_next_action()
            .unwrap_or_else(|error| panic!("input at ({x}, {z}): {error}"));
        script
            .flush_frame()
            .unwrap_or_else(|error| panic!("layout at ({x}, {z}): {error}"));
        script.tick_tweens(0.16).unwrap();
        script.flush_frame().unwrap();
        let state = script.state.borrow();
        assert_eq!(state.placements[&player].world_cell, at(x, 0, z).1);
        assert!(state.placements.len() + state.nodes.layout.len() <= MAX_SCENE_ITEMS);
    };
    let home = at(1, -1, 1);
    let coast = at(93, -1, 40);
    assert!(script.state.borrow().occupied.contains_key(&home));
    assert!(!script.state.borrow().occupied.contains_key(&coast));
    assert!(initial.spawns.iter().any(|block| {
        matches!(block.definition.model.as_deref().map(|model| &model.geometry),
            Some(ModelGeometry::Gltf(path)) if path.ends_with("/grass-base.glb"))
            && block.definition.occupied_cells.len() == 6
            && !block.definition.collidable
    }));
    assert!(town_bent_grass(&script).is_empty());

    step(&mut script, Action::Down, 6, 8);
    assert!(town_bent_grass(&script).contains(&(6, 8)));
    step(&mut script, Action::Down, 6, 9);
    assert!(town_bent_grass(&script).contains(&(6, 9)));
    assert!(!town_bent_grass(&script).contains(&(6, 8)));
    step(&mut script, Action::Right, 7, 9);
    assert!(town_bent_grass(&script).contains(&(7, 9)));
    assert!(!town_bent_grass(&script).contains(&(6, 9)));
    step(&mut script, Action::Left, 6, 9);
    step(&mut script, Action::Up, 6, 8);
    for x in (4..6).rev() {
        step(&mut script, Action::Left, x, 8);
    }
    assert!(town_bent_grass(&script).iter().all(|(x, _)| *x != 6));
    for z in 9..=18 {
        step(&mut script, Action::Down, 4, z);
    }
    for x in 5..=6 {
        step(&mut script, Action::Right, x, 18);
    }
    for z in 19..=25 {
        step(&mut script, Action::Down, 6, z);
    }
    assert!(script.state.borrow().occupied.contains_key(&at(11, -1, 27)));
    assert!(!script.state.borrow().occupied.contains_key(&at(10, -1, 27)));
    for x in 7..=93 {
        step(&mut script, Action::Right, x, 25);
    }
    for z in 26..=40 {
        step(&mut script, Action::Down, 93, z);
    }
    assert!(!script.state.borrow().occupied.contains_key(&home));
    assert!(script.state.borrow().occupied.contains_key(&coast));
    assert!(!script.state.borrow().occupied.contains_key(&at(94, -1, 40)));
    step(&mut script, Action::Right, 93, 40);

    for x in (6..93).rev() {
        step(&mut script, Action::Left, x, 40);
    }
    for z in (18..40).rev() {
        step(&mut script, Action::Up, 6, z);
    }
    for x in (4..6).rev() {
        step(&mut script, Action::Left, x, 18);
    }
    for z in (8..18).rev() {
        step(&mut script, Action::Up, 4, z);
    }
    for x in 5..=6 {
        step(&mut script, Action::Right, x, 8);
    }
    step(&mut script, Action::Up, 6, 7);
    assert!(script.state.borrow().occupied.contains_key(&home));
    assert!(!script.state.borrow().occupied.contains_key(&coast));
}

fn town_terrain_at(blocks: &[BlockPlacement], x: f32, z: f32) -> (f32, [f32; 3]) {
    blocks
        .iter()
        .find_map(|block| {
            let ModelGeometry::Terrain(mesh) = &block.definition.model.as_ref()?.geometry else {
                return None;
            };
            let local_x = x - block.world_cell.x as f32;
            let local_z = z - block.world_cell.z as f32;
            mesh.quads
                .iter()
                .find(|quad| {
                    quad.normal[1] == 1.
                        && quad.corners[0][0] <= local_x
                        && local_x < quad.corners[2][0]
                        && quad.corners[0][2] <= local_z
                        && local_z < quad.corners[2][2]
                })
                .map(|quad| {
                    let height = block.position.y
                        + block.definition.model_offset.y
                        + quad.corners[0][1] * block.definition.model_scale.y;
                    (height, quad.color)
                })
        })
        .unwrap_or_else(|| panic!("missing generated terrain at ({x}, {z})"))
}

#[test]
fn town_coast_keeps_the_walkable_footprint_on_the_dry_side_of_the_generated_surface() {
    let source = include_str!("../../../../assets/town.luau").replace(
        "cell = vec(6, 0, 7), heading",
        "cell = vec(93, 0, 57), heading",
    );
    let mut script = GameScript::new(source).unwrap();
    let initial = script.start_layout().unwrap();
    let state = script.state.borrow();
    for (x, z, land) in [
        (93, 40, true),
        (94, 40, false),
        (95, 59, true),
        (96, 59, false),
    ] {
        let (height, _) = town_terrain_at(&initial.spawns, x as f32 + 0.5, z as f32 + 0.5);
        assert_eq!(
            state
                .occupied
                .contains_key(&(SceneId::DEFAULT, GridCell { x, y: -1, z })),
            land
        );
        assert!(
            (height - if land { 0. } else { -0.4 }).abs() < 0.0001,
            "({x}, {z}) {height}"
        );
    }
}

#[test]
fn town_roads_join_on_both_sides_of_village_field_and_wetland_chunk_edges() {
    let source = include_str!("../../../../assets/town.luau");
    let road = [0.75, 0.62, 0.42];
    for (x, z, seams) in [
        (6, 7, &[(1., 7.5, true), (17., 7.5, true)][..]),
        (13, 32, &[(13.5, 33., false)][..]),
        (49, 25, &[(49., 25.5, true)][..]),
        (64, 40, &[(65., 40.5, true), (64.5, 33., false)][..]),
        (74, 50, &[(64.5, 49., false), (81., 56.5, true)][..]),
    ] {
        let mut script = GameScript::new(source.replace(
            "cell = vec(6, 0, 7), heading",
            &format!("cell = vec({x}, 0, {z}), heading"),
        ))
        .unwrap();
        let initial = script.start_layout().unwrap();
        for &(x, z, crosses_x) in seams {
            for offset in [-0.02, 0.02] {
                let (x, z) = if crosses_x {
                    (x + offset, z)
                } else {
                    (x, z + offset)
                };
                let (height, color) = town_terrain_at(&initial.spawns, x, z);
                assert!(height.abs() < 0.0001);
                assert_eq!(color, road, "road stops near ({x}, {z})");
                assert!(script.state.borrow().occupied.contains_key(&(
                    SceneId::DEFAULT,
                    GridCell {
                        x: x.floor() as i32,
                        y: -1,
                        z: z.floor() as i32,
                    },
                )));
            }
        }
    }
}

#[test]
fn town_generates_open_water_creek_and_wilderness_with_matching_walkable_cells() {
    let source = include_str!("../../../../assets/town.luau");
    for (x, z, cells) in [
        (11, 26, &[(10, 27, -0.2, false), (11, 27, -0.2, true)][..]),
        (6, 83, &[(6, 82, 0., true), (6, 79, 0., true)][..]),
        (91, 56, &[(97, 58, -0.4, false), (94, 58, 0., true)][..]),
    ] {
        let mut script = GameScript::new(source.replace(
            "cell = vec(6, 0, 7), heading",
            &format!("cell = vec({x}, 0, {z}), heading"),
        ))
        .unwrap();
        let initial = script.start_layout().unwrap();
        for &(x, z, expected_height, solid) in cells {
            let (height, _) = town_terrain_at(&initial.spawns, x as f32 + 0.5, z as f32 + 0.5);
            assert!((height - expected_height).abs() < 0.0001, "({x}, {z})");
            assert_eq!(
                script
                    .state
                    .borrow()
                    .occupied
                    .contains_key(&(SceneId::DEFAULT, GridCell { x, y: -1, z })),
                solid,
                "({x}, {z})"
            );
        }
    }
}

#[test]
fn town_creek_bends_across_chunks_and_only_the_bridge_supports_walkers() {
    let source = include_str!("../../../../assets/town.luau");
    let mut previous = BTreeSet::new();
    let mut widths = BTreeSet::new();
    for (start, xs) in [(15, 7..=24), (33, 25..=43), (52, 44..=62)] {
        let mut script = GameScript::new(source.replace(
            "cell = vec(6, 0, 7), heading",
            &format!("cell = vec({start}, 0, 30), heading"),
        ))
        .unwrap();
        let initial = script.start_layout().unwrap();
        let state = script.state.borrow();
        for x in xs {
            let current = (26..40)
                .filter(|&z| {
                    let (height, _) =
                        town_terrain_at(&initial.spawns, x as f32 + 0.5, z as f32 + 0.5);
                    let water = height < -0.1;
                    assert_eq!(
                        state
                            .occupied
                            .contains_key(&(SceneId::DEFAULT, GridCell { x, y: -1, z })),
                        !water || (x == 11 && (27..=28).contains(&z)),
                        "({x}, {z})",
                    );
                    water
                })
                .collect::<BTreeSet<_>>();
            assert!(!current.is_empty());
            assert!(
                previous.is_empty() || !previous.is_disjoint(&current),
                "x={x}"
            );
            widths.insert(current.len());
            previous = current;
        }
        // Reeds and stones add geometry to the terrain mesh without adding scene entities.
        assert!(initial.spawns.iter().any(|block| {
            let Some(ModelGeometry::Terrain(mesh)) =
                block.definition.model.as_ref().map(|model| &model.geometry)
            else {
                return false;
            };
            mesh.quads.iter().any(|quad| {
                quad.normal == [0., 1., 0.]
                    && quad.corners[0][1] > 5.
                    && quad.color == [0.53, 0.56, 0.50]
            })
        }));
    }
    assert!(widths.len() >= 4);
}

#[test]
fn town_hill_spans_chunks_with_solid_terraces_and_a_clear_path_at_its_foot() {
    let source = include_str!("../../../../assets/town.luau").replace(
        "cell = vec(6, 0, 7), heading",
        "cell = vec(16, 0, 58), heading",
    );
    let mut script = GameScript::new(source).unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    for x in [1, 17] {
        assert!(initial.spawns.iter().any(|block| block.world_cell
            == (GridCell { x, y: -1, z: 49 })
            && matches!(
                &block.definition.model.as_ref().unwrap().geometry,
                ModelGeometry::Terrain(_)
            )));
    }
    for (x, y) in [(16, 0), (16, 1), (16, 2), (17, 0), (17, 1)] {
        assert!(
            script
                .state
                .borrow()
                .occupied
                .contains_key(&(SceneId::DEFAULT, GridCell { x, y, z: 63 }))
        );
    }
    dispatch(&mut script, Action::Down);
    assert!(script.example_preview().contains("길이 막혀"));
    dispatch(&mut script, Action::Right);
    tick_town(&mut script, 0.16);
    assert!(script.example_preview().starts_with("위치 (17, 58)"));
}

#[test]
fn only_the_resident_in_dialogue_stops_until_the_screen_closes() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    let nodes = initial.nodes.as_deref().unwrap();
    let nari = town_actor(nodes, "/nari.glb");
    let yeoul = town_actor(nodes, "/yeoul.glb");
    advance_town_until(&mut script, |script| {
        script.example_preview().contains("나리에게 말 걸기")
    });
    tick_town(&mut script, 0.2);
    click(&mut script, &nari).unwrap();
    advance_town_until(&mut script, |script| script.screen.view.is_some());

    let cell =
        |script: &GameScript, actor: &str| script.state.borrow().placements[actor].world_cell;
    let standing = cell(&script, &nari);
    let passing = cell(&script, &yeoul);
    advance_town_until(&mut script, |script| cell(script, &yeoul) != passing);
    assert_eq!(cell(&script, &nari), standing);
    assert_eq!(script.screen.view.as_ref().unwrap().title, "나리");
    assert_eq!(
        town_limb_pitches(&script.state.borrow().nodes.layout, &nari, "/leg.glb"),
        [0., 0.]
    );

    dispatch(&mut script, Action::Cancel);
    assert!(script.screen.view.is_none());
    advance_town_until(&mut script, |script| cell(script, &nari) != standing);
}

#[test]
fn a_resident_waits_for_an_occupied_route_cell_then_resumes() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    let nari = town_actor(initial.nodes.as_deref().unwrap(), "/nari.glb");
    let cell = |script: &GameScript| script.state.borrow().placements[&nari].world_cell;
    dispatch(&mut script, Action::Right);
    for _ in 0..12 {
        tick_town(&mut script, 0.2);
    }
    assert_eq!(script.example_preview(), "위치 (7, 7)");
    let waiting = cell(&script);
    assert_eq!((waiting.x, waiting.z), (7, 8));
    assert_eq!(
        town_limb_pitches(&script.state.borrow().nodes.layout, &nari, "/leg.glb"),
        [0., 0.]
    );

    dispatch(&mut script, Action::Up);
    advance_town_until(&mut script, |script| cell(script) != waiting);
    assert_eq!(cell(&script).z, 7);
}

#[test]
fn top_screen_owns_input_and_restores_the_menu_then_the_field() {
    let mut script = GameScript::new(source(
        r#"
        local menu, set_menu = engine.create_signal(false)
        local confirm, set_confirm = engine.create_signal(false)
        local log = ""
        engine.on_action(function(action)
            log ..= "/" .. action
            if action == "interact" then set_menu(true) end
        end)
        engine.mount({
            engine.Block({model=model, occupied_cells={{x=0,y=0,z=0}},
                on_click=function() log ..= "/click" end}),
            engine.Screen({open=menu, title="Menu", choices={"Read", "Save"},
                on_select=function(choice)
                    log ..= "/" .. choice
                    set_confirm(true)
                end,
                on_cancel=function() set_menu(false) end}),
            engine.Screen({open=confirm, title="Confirm",
                on_cancel=function() set_confirm(false) end}),
        })
        return nil, function() return log end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Interact);
    script.queue_action(Action::Interact);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "/interact");
    assert_eq!(script.screen.view.as_ref().unwrap().title, "Menu");
    click(&mut script, "block-1").unwrap();
    dispatch(&mut script, Action::Down);
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "/interact/2");
    assert_eq!(script.screen.view.as_ref().unwrap().title, "Confirm");
    dispatch(&mut script, Action::Interact);
    dispatch(&mut script, Action::Cancel);
    let menu = script.screen.view.as_ref().unwrap();
    assert_eq!(menu.title, "Menu");
    assert_eq!(menu.selected, 2);
    dispatch(&mut script, Action::Cancel);
    assert!(script.screen.view.is_none());
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.example_preview(), "/interact/2/click");
}

#[test]
fn stale_choice_actions_cannot_select_from_a_new_view() {
    let mut script = GameScript::new(source(
        r#"
        local count, set_count = engine.create_signal(0)
        return engine.mount(engine.Screen({
            title="Menu", text=function() return "" .. count() end,
            choices=function() return if count() == 0 then {"Advance"} else {"New choice"} end,
            on_select=function() set_count(count() + 1) end,
        }))
        "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    let revision = script.screen.revision;
    script.queue_screen_choice(revision, 0);
    script.queue_screen_choice(revision, 1);
    script.queue_screen_choice(revision, 1);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.screen.view.as_ref().unwrap().text, "1");
    assert_ne!(script.screen.revision, revision);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.screen.view.as_ref().unwrap().text, "1");
}

#[test]
fn holding_movement_crosses_busy_chunk_boundaries_and_enters_the_generated_world() {
    let source = include_str!("../../../../assets/town.luau");
    let routes = [
        (15, 2, KeyCode::ArrowDown, 15, 8, 88),
        (6, 20, KeyCode::ArrowUp, 6, 18, 45),
        (6, 15, KeyCode::ArrowDown, 6, 30, 170),
        (39, 25, KeyCode::ArrowLeft, 29, 25, 120),
        (6, 78, KeyCode::ArrowDown, 6, 86, 105),
        (4, 36, KeyCode::ArrowLeft, -4, 36, 105),
        (80, 40, KeyCode::ArrowRight, 92, 40, 150),
        (24, 69, KeyCode::ArrowLeft, 6, 69, 205),
    ];

    for (x, z, key, goal_x, goal_z, max_frames) in routes {
        let source = source.replace(
            "cell = vec(6, 0, 7), heading",
            &format!("cell = vec({x}, 0, {z}), heading"),
        );
        for timesteps in [[1. / 60.; 4], [1. / 30.; 4], [0.25, 0.01, 0.07, 0.02]] {
            let mut script = GameScript::new(source.clone()).unwrap();
            script.enable_frame_metrics();
            let initial = script.start_layout().unwrap();
            let player = town_actor(initial.nodes.as_deref().unwrap(), "/player.glb");
            let goal = GridCell {
                x: goal_x,
                y: 0,
                z: goal_z,
            };
            script.set_movement_key(key, true);
            let mut reached = false;
            for frame in 0..max_frames {
                let previous = script.state.borrow().placements[&player].world_cell;
                let frame = (|| {
                    script.tick_tweens(timesteps[frame % timesteps.len()])?;
                    script.advance_frame();
                    script.dispatch_next_action()?;
                    script.flush_frame()
                })();
                frame.unwrap_or_else(|error| {
                    panic!("{key:?} from ({x}, {z}) at {previous:?}: {error}")
                });
                if script.state.borrow().placements[&player].world_cell == goal {
                    reached = true;
                    break;
                }
            }
            assert!(reached, "{key:?} from ({x}, {z}) never reached {goal:?}");
            assert!(script.is_running());
        }
    }
}

#[test]
fn town_adventure_connects_the_shop_study_and_both_cave_exits() {
    let mut script = GameScript::new(include_str!("../../../../assets/town.luau").into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    let step = |script: &mut GameScript, action, x, z, place: &str| {
        let before = script.example_preview();
        dispatch(script, action);
        script
            .tick_tweens(0.16)
            .unwrap_or_else(|error| panic!("{before} → ({x}, {z}) {place}: {error}"));
        script
            .flush_frame()
            .unwrap_or_else(|error| panic!("{before} → ({x}, {z}) {place}: {error}"));
        let view = script.example_preview();
        assert!(
            view.starts_with(&format!("위치 ({x}, {z})")) && view.contains(place),
            "{before} → ({x}, {z}) {place}: {view}"
        );
    };
    let interact = |script: &mut GameScript, title: &str| {
        dispatch(script, Action::Interact);
        assert_eq!(script.screen.view.as_ref().unwrap().title, title);
    };

    step(&mut script, Action::Up, 6, 6, "");
    for x in 7..=9 {
        step(&mut script, Action::Right, x, 6, "");
    }
    step(&mut script, Action::Up, 9, 5, "갈대상회 들어가기");
    step(&mut script, Action::Up, 4, 6, "갈대상회");
    assert_ne!(script.scene_snapshot().active, SceneId::DEFAULT);
    step(&mut script, Action::Up, 4, 5, "갈대상회");
    step(&mut script, Action::Up, 4, 4, "갈대상회");
    interact(&mut script, "갈대상회");
    assert!(script.screen.view.as_ref().unwrap().text.contains("12닢"));
    interact(&mut script, "갈대상회");
    assert!(script.screen.view.as_ref().unwrap().text.contains("7닢"));
    interact(&mut script, "갈대상회");
    assert!(
        script
            .screen
            .view
            .as_ref()
            .unwrap()
            .text
            .contains("이미 들어")
    );
    dispatch(&mut script, Action::Down);
    interact(&mut script, "갈대상회");
    assert!(script.screen.view.as_ref().unwrap().text.contains("4닢"));
    dispatch(&mut script, Action::Cancel);
    for z in 5..=6 {
        step(&mut script, Action::Down, 4, z, "갈대상회");
    }
    step(&mut script, Action::Down, 9, 4, "");
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);

    for z in 5..=6 {
        step(&mut script, Action::Down, 9, z, "");
    }
    for x in (3..9).rev() {
        step(&mut script, Action::Left, x, 6, "");
    }
    step(&mut script, Action::Up, 4, 6, "바람 연구소");
    for z in (4..6).rev() {
        step(&mut script, Action::Up, 4, z, "바람 연구소");
    }
    interact(&mut script, "연구원 해온");
    assert!(script.screen.view.as_ref().unwrap().text.contains("울림굴"));
    dispatch(&mut script, Action::Cancel);
    for z in 5..=6 {
        step(&mut script, Action::Down, 4, z, "바람 연구소");
    }
    step(&mut script, Action::Down, 3, 5, "");
    for z in 6..=8 {
        step(&mut script, Action::Down, 3, z, "");
    }
    step(&mut script, Action::Right, 4, 8, "");
    for z in 9..=18 {
        step(&mut script, Action::Down, 4, z, "");
    }
    for x in 5..=6 {
        step(&mut script, Action::Right, x, 18, "");
    }
    for z in 19..=25 {
        step(&mut script, Action::Down, 6, z, "");
    }
    for x in 7..=16 {
        step(&mut script, Action::Right, x, 25, "");
    }
    for z in 26..=33 {
        step(&mut script, Action::Down, 16, z, "");
    }
    for x in 17..=18 {
        step(&mut script, Action::Right, x, 33, "");
    }
    step(&mut script, Action::Up, 4, 6, "울림굴");
    assert!(
        script
            .scene_nodes()
            .iter()
            .any(|node| { node.placed && matches!(node.value, NodeValue::PointLight { .. }) })
    );
    step(&mut script, Action::Left, 3, 6, "울림굴");
    for z in (4..6).rev() {
        step(&mut script, Action::Up, 3, z, "울림굴");
    }
    step(&mut script, Action::Left, 2, 4, "울림굴");
    for z in (2..4).rev() {
        step(&mut script, Action::Up, 2, z, "울림굴");
    }
    interact(&mut script, "오래된 풍향판");
    dispatch(&mut script, Action::Cancel);
    step(&mut script, Action::Up, 2, 1, "울림굴");
    for x in 3..=7 {
        step(&mut script, Action::Right, x, 1, "울림굴");
    }
    step(&mut script, Action::Up, 7, 0, "울림굴");
    dispatch(&mut script, Action::Right);
    assert!(script.example_preview().contains("길이 막혀"));
    dispatch(&mut script, Action::Interact);
    assert!(script.example_preview().contains("돌빗장을 열었어요"));
    step(&mut script, Action::Right, 38, 38, "솔바람 숲");
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
    step(&mut script, Action::Down, 38, 39, "");
    step(&mut script, Action::Up, 7, 0, "울림굴");
    for z in 1..=5 {
        step(&mut script, Action::Down, 7, z, "울림굴");
    }
    for x in (4..7).rev() {
        step(&mut script, Action::Left, x, 5, "울림굴");
    }
    step(&mut script, Action::Down, 4, 6, "울림굴");
    step(&mut script, Action::Down, 18, 32, "");
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);

    step(&mut script, Action::Down, 18, 33, "");
    for x in (16..18).rev() {
        step(&mut script, Action::Left, x, 33, "");
    }
    for z in (25..33).rev() {
        step(&mut script, Action::Up, 16, z, "");
    }
    for x in (6..16).rev() {
        step(&mut script, Action::Left, x, 25, "");
    }
    for z in (18..25).rev() {
        step(&mut script, Action::Up, 6, z, "");
    }
    for x in (4..6).rev() {
        step(&mut script, Action::Left, x, 18, "");
    }
    for z in (8..18).rev() {
        step(&mut script, Action::Up, 4, z, "");
    }
    step(&mut script, Action::Left, 3, 8, "");
    for z in (6..8).rev() {
        step(&mut script, Action::Up, 3, z, "");
    }
    step(&mut script, Action::Up, 4, 6, "바람 연구소");
    for z in (4..6).rev() {
        step(&mut script, Action::Up, 4, z, "바람 연구소");
    }
    interact(&mut script, "연구원 해온");
    assert!(script.screen.view.as_ref().unwrap().text.contains("8닢"));
    dispatch(&mut script, Action::Cancel);
    interact(&mut script, "연구원 해온");
    assert!(!script.screen.view.as_ref().unwrap().text.contains("8닢"));
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Cancel);
    interact(&mut script, "가방");
    let bag = &script.screen.view.as_ref().unwrap().text;
    assert!(bag.contains("12닢") && !bag.contains("풍향판"));
    assert!(script.is_running());
}

#[test]
fn town_cave_requires_a_lamp_and_resident_can_read_the_journal() {
    let source = include_str!("../../../../assets/town.luau").replace(
        "cell = vec(6, 0, 7), heading",
        "cell = vec(18, 0, 33), heading",
    );
    let mut script = GameScript::new(source).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    dispatch(&mut script, Action::Up);
    tick_town(&mut script, 0.16);
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
    assert!(
        script
            .screen
            .view
            .as_ref()
            .unwrap()
            .text
            .contains("등불을 구해")
    );
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Cancel);
    assert_eq!(script.screen.view.as_ref().unwrap().title, "여행 수첩");
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.screen.view.as_ref().unwrap().title, "가방");
    assert!(
        script
            .screen
            .view
            .as_ref()
            .unwrap()
            .text
            .contains("등불 · 없음")
    );
}

#[test]
fn town_exit_can_be_retried_from_the_same_cell_after_the_obstruction_leaves() {
    let source = include_str!("../../../../assets/town.luau")
        .replace(
            "cell = vec(6, 0, 7), heading = \"right\"",
            "cell = vec(3, 0, 6), heading = \"up\"",
        )
        .replace(
            "local targets, patrols = {}, {}",
            "local targets, patrols = {}, {}\n        local blocked, set_blocked = engine.create_signal(false)",
        )
        .replace("set_room(place.name)", "set_room(place.name)\n                set_blocked(true)")
        .replace(
            "if action == \"interact\" then\n                if mover.moving() then return end",
            "if action == \"cancel\" then set_blocked(false) return end\n            if action == \"interact\" then\n                if mover.moving() then return end",
        )
        .replace(
            "active_land(field_cell, residents_in_chunk),",
            "active_land(field_cell, residents_in_chunk),\n            Block({cell = vec(3, 0, 5), occupied_cells = single, placed = blocked}),",
        );
    let mut script = GameScript::new(source).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    dispatch(&mut script, Action::Interact);
    tick_town(&mut script, 0.16);
    assert_ne!(script.scene_snapshot().active, SceneId::DEFAULT);

    dispatch(&mut script, Action::Down);
    tick_town(&mut script, 0.16);
    let view = script.example_preview();
    assert!(
        view.starts_with("위치 (4, 7)") && view.contains("출구가 막혀"),
        "{view}"
    );
    dispatch(&mut script, Action::Interact);
    assert_ne!(script.scene_snapshot().active, SceneId::DEFAULT);

    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
    assert!(script.example_preview().starts_with("위치 (3, 5)"));
}

#[test]
fn every_town_building_entrance_returns_to_its_own_threshold() {
    let source = include_str!("../../../../assets/town.luau");
    let entrances = [
        (3, 5, "바람 연구소"),
        (9, 4, "갈대상회"),
        (11, 10, "나루 쉼터"),
        (23, 5, "보리 창고"),
        (3, 21, "과수원지기 집"),
        (25, 19, "바람곶 안내소"),
        (10, 36, "들길 보급소"),
        (38, 44, "솔바람 산장"),
        (25, 66, "황토 관측소"),
        (77, 56, "갈대 습지 초소"),
        (30, 22, "바람곶 등대"),
        (89, 71, "긴해안 등대"),
    ];
    for (x, z, name) in entrances {
        let text = source.replace(
            "cell = vec(6, 0, 7), heading = \"right\"",
            &format!("cell = vec({x}, 0, {}), heading = \"up\"", z + 1),
        );
        let mut script = GameScript::new(text).unwrap();
        script.enable_frame_metrics();
        script.start_layout().unwrap();
        dispatch(&mut script, Action::Interact);
        tick_town(&mut script, 0.16);
        assert!(
            script
                .example_preview()
                .starts_with(&format!("위치 (4, 6) · {name}")),
            "{name}: {}",
            script.example_preview()
        );
        dispatch(&mut script, Action::Down);
        tick_town(&mut script, 0.16);
        assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT, "{name}");
        assert!(
            script
                .example_preview()
                .starts_with(&format!("위치 ({x}, {z})")),
            "{name}: {}",
            script.example_preview()
        );
    }
}

#[test]
fn field_supply_cache_can_only_be_collected_once() {
    let source = include_str!("../../../../assets/town.luau").replace(
        "cell = vec(6, 0, 7), heading = \"right\"",
        "cell = vec(3, 0, 31), heading = \"up\"",
    );
    let mut script = GameScript::new(source).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    dispatch(&mut script, Action::Interact);
    assert!(script.screen.view.as_ref().unwrap().text.contains("3닢"));
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Interact);
    assert!(script.screen.view.is_none());
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Interact);
    assert!(script.screen.view.as_ref().unwrap().text.contains("15닢"));
}
