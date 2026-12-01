use super::*;

#[test]
fn model_props_update_without_recreating_the_component_or_occupancy() {
    let mut script = GameScript::new(source(
        r#"
        local alternate=engine.create_box_model({size={x=2,y=1,z=1},color={r=1,g=0,b=0}})
        local mode,set_mode=engine.create_signal(false)
        local Box=engine.component(function()
            return engine.block(function() return if mode() then alternate else model end,{
                occupied_cells={{x=0,y=0,z=0}},
                model_offset=function() return {x=if mode() then 1 else 0.5,y=0.5,z=0.5} end,
                model_scale=function() return {x=if mode() then 2 else 1} end,
                model_rotation=function() return {y=if mode() then 90 else 0} end,
                on_click=function() set_mode(not mode()) end,
            })
        end)
        return engine.mount(Box())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let occupied = script.state.borrow().occupied.clone();
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
    let state = script.state.borrow();
    let definition = &state.instances["block-1"].definition;
    assert_eq!(definition.model.as_ref().unwrap().id, 1);
    assert_eq!(definition.model_offset.x, 1.);
    assert_eq!(definition.model_scale.x, 2.);
    assert!(
        definition
            .model_rotation
            .abs_diff_eq(Quat::from_rotation_y(std::f32::consts::FRAC_PI_2), 0.0001)
    );
    assert_eq!(state.occupied, occupied);
    assert_eq!(state.active_handlers, 1);
    assert_eq!(state.component_runs, 1);
}

#[test]
fn lights_and_cameras_are_declarations_owned_by_components() {
    let mut script=GameScript::new(source(r#"
        local mode,set_mode=engine.create_signal(false)
        local View=engine.component(function(props)
            return {engine.point_light({intensity=function() return if props.mode() then 900000 else 500000 end}),
                engine.camera({position=function() return {x=if props.mode() then 6 else 4,y=3,z=6} end,
                    target={x=0,y=0,z=0},fov=function() return if props.mode() then 60 else 45 end})}
        end)
        return engine.mount({View({mode=mode}),engine.block(model,{occupied_cells={{x=0,y=0,z=0}},
            on_click=function() set_mode(not mode()) end})})
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_runs, 1);
    assert_eq!(script.state.borrow().occupied.len(), 1);
}

#[test]
fn invalid_camera_props_do_not_partially_commit_block_model_or_light_changes() {
    let mut script=GameScript::new(source(r#"
        local changed,set_changed=engine.create_signal(false)
        return engine.mount({
            engine.block(model,{occupied_cells={{x=0,y=0,z=0}},model_scale=function() return {x=if changed() then 2 else 1} end,
                on_click=function() set_changed(true) end}),
            engine.point_light({intensity=function() return if changed() then 900000 else 500000 end}),
            engine.camera({fov=function() return if changed() then 0 else 45 end}),
        })
    "#)).unwrap();
    script.spawn().unwrap();
    let before = script.scene_nodes();
    assert!(click(&mut script, "block-1").unwrap_err().contains("fov"));
    assert_eq!(script.scene_nodes(), before);
    assert_eq!(
        script.state.borrow().instances["block-1"]
            .definition
            .model_scale,
        Vec3::ONE
    );
    assert_eq!(script.state.borrow().occupied.len(), 1);
}

#[test]
fn node_placement_preserves_components_and_when_releases_their_lifetimes_and_quotas() {
    let mut script = GameScript::new(source(
        r#"
        local visible,set_visible=engine.create_signal(true)
        local placed,set_placed=engine.create_signal(true)
        local cleaned=0
        local Lamp=engine.component(function()
            engine.on_cleanup(function() cleaned+=1 end)
            return engine.point_light({placed=placed})
        end)
        local View=engine.component(function()
            engine.on_cleanup(function() cleaned+=1 end)
            return engine.camera({placed=placed})
        end)
        local step=0
        return engine.mount({engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step%4==1 then set_placed(false)
            elseif step%4==2 then set_visible(false)
            elseif step%4==3 then
                if cleaned~=2*((step+1)/4) then cleanup_did_not_run() end
                set_visible(true)
            else set_placed(true) end
        end}),engine.when(visible,{Lamp(),View()})})
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let first = script.scene_nodes()[0].id;
    click(&mut script, "block-1").unwrap();
    assert!(script.scene_nodes().iter().all(|node| !node.placed));
    assert_eq!(script.scene_nodes()[0].id, first);
    assert_eq!(script.state.borrow().component_runs, 2);
    click(&mut script, "block-1").unwrap();
    assert!(script.scene_nodes().is_empty());
    for _ in 0..62 {
        click(&mut script, "block-1").unwrap();
    }
    assert_eq!(script.scene_nodes().len(), 2);
    assert!(script.scene_nodes().iter().all(|node| node.placed));
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(script.scene_nodes().is_empty());
}

#[test]
fn node_inputs_reject_unknown_fields_invalid_numbers_and_duplicate_active_cameras() {
    for body in [
        "engine.mount(engine.point_light({unknown=true}))",
        "engine.mount(engine.point_light({intensity=-1}))",
        "engine.mount(engine.point_light({range=0}))",
        "engine.mount(engine.point_light({color={r=2,g=0,b=0}}))",
        "engine.mount(engine.SpotLight({inner_angle=40,outer_angle=20}))",
        "engine.mount(engine.SpotLight({position={x=0,y=0,z=0},target={x=0,y=0,z=0}}))",
        "engine.mount({engine.SceneEnvironment({}),engine.SceneEnvironment({})})",
        "engine.mount(engine.SceneEnvironment({fog={density=-1}}))",
        "engine.mount(engine.SceneEnvironment({sun_time=25}))",
        "engine.mount(engine.SceneEnvironment({sun_shadow_distance=0}))",
        "engine.mount(engine.Block({occupied_size={x=1,y=1,z=1},children=engine.Mesh({model=model,motion={period=0}})}))",
        "engine.mount(engine.camera({position={x=0,y=0,z=0},target={x=0,y=0,z=0}}))",
        "engine.mount(engine.camera({fov=180}))",
        "engine.mount(engine.camera({active=1}))",
        "engine.mount({engine.camera({}),engine.camera({})})",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
    }
}

#[test]
fn voxel_preview_changes_lighting_props_without_moving_or_recreating_models() {
    let mut script = GameScript::new(include_str!("../../../../assets/voxel.luau").into()).unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    assert_eq!(initial.spawns.len(), 4);
    assert_eq!(script.example_preview(), "낮");
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(script.example_preview(), "밤");
    assert!(changes.spawns.is_empty() && changes.moves.is_empty() && changes.models.is_empty());
    let nodes = changes.nodes.unwrap();
    assert!(nodes.iter().any(|node| matches!(
        node.value,
        NodeValue::Environment {
            sun_intensity: 350.,
            fog: Some((_, 0.095)),
            ..
        }
    )));
    assert!(nodes.iter().any(|node| matches!(
        node.value,
        NodeValue::SpotLight {
            intensity: 55000.,
            ..
        }
    )));
}

#[test]
fn nested_groups_translate_multi_cell_occupancy_and_keep_event_parent_and_id() {
    let mut script = GameScript::new(source(
        r#"
        local moved,set_moved=engine.create_signal(false)
        local Root=engine.component(function()
            return engine.Group({
                position=function() return {x=if moved() then 4 else 0} end,
                children=engine.Block({model=model,occupied_cells={{x=0,y=0,z=0}},
                    on_click=function() set_moved(not moved()) end,
                    children=engine.Group({position={x=2},children={
                        engine.Block({model=model,occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
                            on_click=function() end}),
                        engine.PointLight({position={x=1,y=2,z=3}}),
                    }}),
                }),
            })
        end)
        return engine.mount(Root())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
    assert_eq!(changes.moves.len(), 2);
    assert!(changes.models.is_empty());
    let state = script.state.borrow();
    assert_eq!(state.component_runs, 1);
    assert_eq!(state.active_handlers, 2);
    assert_eq!(state.parents["block-2"], "block-1");
    let cell = |x| (SceneId::DEFAULT, GridCell { x, y: 0, z: 0 });
    assert_eq!(state.occupied.len(), 3);
    assert_eq!(state.occupied[&cell(4)], "block-1");
    assert_eq!(state.occupied[&cell(6)], "block-2");
    assert_eq!(state.occupied[&cell(7)], "block-2");
    assert_eq!(state.nodes.layout[0].position, Vec3::new(3., 2., 3.));
}

#[test]
fn rotating_a_group_with_a_nested_block_keeps_the_previous_layout() {
    let mut script = GameScript::new(source(
        r#"
        local moved,set_moved=engine.create_signal(false)
        return engine.mount(engine.Group({
            position=function() return {x=if moved() then 4 else 0} end,
            rotation=function() return {y=if moved() then 90 else 0} end,
            children={
                engine.PointLight({position={x=0,y=2,z=0}}),
                engine.Group({children=engine.Block({model=model,
                    occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
                    on_click=function() set_moved(true) end,
                })}),
            },
        }))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let occupied = script.state.borrow().occupied.clone();
    let nodes = script.scene_nodes();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("회전은 0도여야 합니다")
    );
    assert_eq!(script.state.borrow().occupied, occupied);
    assert_eq!(script.scene_nodes(), nodes);
}

#[test]
fn conflicting_group_move_leaves_all_existing_cells_and_scene_nodes_intact() {
    let mut script = GameScript::new(source(
        r#"
        local position,set_position=engine.create_signal({x=0})
        return engine.mount({
            engine.Group({position=position,children={
                engine.Block({model=model,occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
                    on_click=function() set_position({x=3}) end}),
                engine.PointLight({position={x=0,y=2,z=0}}),
            }}),
            engine.Block({model=model,cell={x=4,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}}),
        })
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let occupied = script.state.borrow().occupied.clone();
    let nodes = script.scene_nodes();
    assert!(click(&mut script, "block-1").unwrap_err().contains("점유"));
    assert_eq!(script.state.borrow().occupied, occupied);
    assert_eq!(script.scene_nodes(), nodes);
}

#[test]
fn group_placement_toggles_descendants_without_recreating_their_components() {
    let mut script = GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        local Child=engine.component(function()
            return engine.Block({model=model,cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(not placed()) end}),
            engine.Group({placed=placed,children={Child(),engine.Camera({})}}),
        })
    "#)).unwrap();
    script.spawn().unwrap();
    let camera = script.scene_nodes()[0].id;
    let hidden = click(&mut script, "block-1").unwrap();
    assert_eq!(hidden.despawns, vec!["block-2"]);
    assert!(!script.scene_nodes()[0].placed);
    let visible = click(&mut script, "block-1").unwrap();
    assert_eq!(visible.spawns[0].id, "block-2");
    assert_eq!(script.scene_nodes()[0].id, camera);
    assert!(script.scene_nodes()[0].placed);
    assert_eq!(script.state.borrow().active_handlers, 2);
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn groups_allow_free_camera_transforms_and_reject_off_grid_block_transforms() {
    let mut script = GameScript::new(source(
        r#"
        return engine.mount(engine.Group({position={x=0.5},rotation={y=45},scale={x=2},
            children=engine.Camera({position={x=1,y=0,z=0},target={x=0,y=0,z=0}})}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(
        script.scene_nodes()[0]
            .position
            .abs_diff_eq(Vec3::new(0.5 + 2_f32.sqrt(), 0., -2_f32.sqrt()), 0.0001)
    );
    for props in [
        "position={x=0.5}",
        "position={x=0.99999999}",
        "rotation={y=45}",
        "rotation={y=90}",
        "rotation={z=-90}",
        "rotation={y=360}",
        "scale={x=2}",
    ] {
        let mut script = GameScript::new(source(&format!(r#"
            return engine.mount(engine.Group({{{props},children=engine.Block({{model=model,occupied_cells={{{{x=0,y=0,z=0}}}}}})}}))
        "#))).unwrap();
        assert!(
            script.spawn().unwrap_err().contains("블록이 있는 Group"),
            "{props}"
        );
    }
}
