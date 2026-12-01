use super::*;

const SOURCE: &str = r#"return function()
    local model = engine.create_box_model({size={x=1,y=2,z=1},color={r=0,g=0,b=1}})
    local definition = {model=model,model_offset={x=0.5,y=1,z=0.5},occupied_cells={{x=0,y=0,z=0},{x=0,y=1,z=0}}}
    local block = engine.create_block(definition)
    engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
    local dispose = block.subscribe("click",function(event)
        event.target.set_color({r=1,g=0,b=0})
    end)
    return function() dispose() end
end"#;

#[test]
fn constructors_create_a_definition_then_a_subscribed_grid_instance() {
    let mut script = GameScript::new(SOURCE.into()).unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    assert_eq!(blocks[0].position, Vec3::ZERO);
    assert_eq!(blocks[0].color, [0.0, 0.0, 1.0]);
    assert!(script.has_click_handler(&blocks[0].id));
}

fn click(script: &mut GameScript, target: &str) -> Result<WorldChanges, String> {
    let mut local = |_: &str, point| Ok(point);
    let mut raycast = || Ok(Vec::new());
    script.click(
        ClickInput {
            target: target.into(),
            button: bevy::picking::pointer::PointerButton::Primary,
            screen_position: Vec2::ZERO,
            hit: None,
        },
        ClickQueries {
            local_position: &mut local,
            raycast_all: &mut raycast,
        },
    )
}

fn source(body: &str) -> String {
    format!(
        r#"return function()
        local model = engine.create_box_model({{size={{x=3,y=2,z=1}},color={{r=0,g=0,b=1}}}})
        local options = {{model=model,model_offset={{x=0.5,y=1,z=0.5}},occupied_cells={{{{x=0,y=0,z=0}},{{x=0,y=1,z=0}}}}}}
        local definition = options
        {body}
    end"#
    )
}

#[test]
fn plain_definitions_are_snapshotted_and_instances_share_the_model_asset() {
    let mut script = GameScript::new(source(
        r#"
        local first=engine.create_block(definition)
        engine.default_scene.spawn(first,{cell={x=0,y=0,z=0}})
        definition.occupied_cells[1].x=4
        definition.model_offset.x=99
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=1,y=0,z=0}})
        first.set_color({r=1,g=0,b=0})
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert!(!Arc::ptr_eq(&blocks[0].definition, &blocks[1].definition));
    assert!(Arc::ptr_eq(
        blocks[0].definition.model.as_ref().unwrap(),
        blocks[1].definition.model.as_ref().unwrap()
    ));
    assert_eq!(blocks[1].definition.model_offset.x, 99.0);
    assert_eq!(blocks[1].definition.occupied_cells[0].x, 4);
    assert_eq!(
        blocks[0].definition.model.as_ref().unwrap().geometry,
        ModelGeometry::Box(Vec3::new(3.0, 2.0, 1.0))
    );
    assert_eq!(blocks[0].definition.model_offset, Vec3::new(0.5, 1.0, 0.5));
    assert_eq!(
        blocks[0].definition.occupied_cells[0],
        GridCell { x: 0, y: 0, z: 0 }
    );
    assert_eq!(blocks[0].color, [1.0, 0.0, 0.0]);
    assert_eq!(blocks[1].color, [0.0, 0.0, 1.0]);
}

#[test]
fn strings_incomplete_objects_and_wrong_model_handles_are_rejected() {
    for invalid in ["'vending_machine'", "{}", "model"] {
        let mut script =
            GameScript::new(source(&format!("engine.create_block({invalid})"))).unwrap();
        assert!(script.spawn().is_err(), "{invalid}");
    }
    for invalid in ["'model'", "{}", "definition"] {
        let mut script = GameScript::new(source(&format!(
            "options.model={invalid}; engine.create_block(options)"
        )))
        .unwrap();
        assert!(script.spawn().is_err(), "{invalid}");
    }
}

#[test]
fn model_handles_remain_immutable() {
    let mut script = GameScript::new(source("model.size={x=1,y=1,z=1}")).unwrap();
    assert!(script.spawn().is_err());
}

#[test]
fn cells_require_bounded_integer_numbers_in_all_three_coordinates() {
    for invalid in [
        "{x=0.5,y=0,z=0}",
        "{x='1',y=0,z=0}",
        "{x=0,y=0}",
        "{x=0/0,y=0,z=0}",
        "{x=1000001,y=0,z=0}",
        "{x=0.999999999,y=0,z=0}",
    ] {
        let mut script = GameScript::new(source(&format!(
            "engine.default_scene.spawn(engine.create_block(definition),{{cell={invalid}}})"
        )))
        .unwrap();
        assert!(script.spawn().is_err(), "{invalid}");
    }
}

#[test]
fn invalid_or_unbounded_models_and_footprints_are_rejected() {
    for invalid in [
        "{}",
        "{{x=0,y=0,z=0},{x=0,y=0,z=0}}",
        "{[1]={x=0,y=0,z=0},[3]={x=1,y=0,z=0}}",
        "{{x=0,y=0,z=0},extra=true}",
        "{{x=0.5,y=0,z=0}}",
    ] {
        let mut script = GameScript::new(source(&format!(
            "options.occupied_cells={invalid};engine.create_block(options)"
        )))
        .unwrap();
        assert!(script.spawn().is_err(), "{invalid}");
    }
    for options in [
        "{size={x=0,y=1,z=1},color={r=0,g=0,b=1}}",
        "{size={x=101,y=1,z=1},color={r=0,g=0,b=1}}",
        "{size={x=1,y=1,z=1},color={r=2,g=0,b=1}}",
        "{size={x=0/0,y=1,z=1},color={r=0,g=0,b=1}}",
    ] {
        let mut script =
            GameScript::new(source(&format!("engine.create_box_model({options})"))).unwrap();
        assert!(script.spawn().is_err(), "{options}");
    }
    let mut script=GameScript::new(source("options.occupied_cells={};for i=1,17 do options.occupied_cells[i]={x=i,y=0,z=0} end;engine.create_block(options)")).unwrap();
    assert!(script.spawn().is_err());
}

#[test]
fn overlapping_occupied_cells_are_rejected_but_visual_overlap_is_allowed() {
    let mut script = GameScript::new(source(
        r#"
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=0,y=1,z=0}})
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap_err().contains("점유"));
}

#[test]
fn imperative_collision_toggles_push_a_visitor_and_keep_queries_working() {
    let mut script = GameScript::new(source(
        r#"
        local scene = engine.default_scene
        local origin, right = {x=0,y=0,z=0}, {x=1,y=0,z=0}
        local gate = engine.create_block({model=model,collidable=false,occupied_cells={origin,right}})
        local visitor = engine.create_block({model=model,occupied_cells={origin}})
        scene.spawn(gate,{cell=origin})
        if gate.collidable or scene.block_at(right)~=gate then missing_gate() end
        scene.spawn(visitor,{cell=right})
        local hits = scene.blocks_in_box(origin,right)
        if scene.block_at(right)~=visitor or #hits~=2 or hits[1].block~=gate or
            hits[2].block~=visitor then missing_overlap() end
        if not gate.set_collidable(true) or not gate.collidable then could_not_enable() end
        local exit={x=2,y=0,z=0}
        if scene.block_at(right)~=gate or scene.block_at(exit)~=visitor then missing_push() end
        scene.despawn(visitor)
        if not gate.set_collidable(false) or gate.collidable then could_not_disable() end
        scene.spawn(visitor,{cell=right})
        scene.despawn(gate)
        if scene.block_at(origin)~=nil or #scene.blocks_in_box(origin,right)~=1 then stale_gate() end
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().occupied.len(), 1);
}

#[test]
fn enabling_collision_with_no_exit_keeps_all_placements() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local function at(x,z) return {x=x,y=0,z=z} end
        local origin,trapped=at(0,0),at(4,0)
        local gate=engine.create_block({model=model,collidable=false,occupied_cells={origin,trapped}})
        local function wall(cell)
            local block=engine.create_block({model=model,occupied_cells={origin}})
            scene.spawn(block,{cell=cell})
            return block
        end
        local visitor=wall(origin)
        local stuck=wall(trapped)
        for _,cell in {at(3,0),at(5,0),at(4,-1),at(4,1)} do wall(cell) end
        scene.spawn(gate,{cell=origin})
        if gate.set_collidable(true) or gate.collidable then enabled_while_trapped() end
        if scene.block_at(origin)~=visitor or scene.block_at(trapped)~=stuck or
            #scene.blocks_in_box(origin,origin)~=2 then moved_block() end
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().occupied.len(), 6);
}

#[test]
fn hollow_footprints_leave_unoccupied_cells_available() {
    let mut script = GameScript::new(source(
        r#"
        local hollow={model=model,occupied_cells={{x=0,y=0,z=0},{x=2,y=0,z=0},{x=2,y=1,z=0}}}
        engine.default_scene.spawn(engine.create_block(hollow),{cell={x=0,y=0,z=0}})
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=1,y=0,z=0}})
    "#,
    ))
    .unwrap();
    assert_eq!(script.spawn().unwrap().len(), 2);
}

#[test]
fn parent_relative_cells_are_validated_in_world_space() {
    let mut script = GameScript::new(source(
        r#"
        local parent=engine.create_block(definition)
        engine.default_scene.spawn(parent,{cell={x=10,y=0,z=0}})
        engine.default_scene.spawn(engine.create_block(definition),{parent=parent,cell={x=2,y=0,z=0}})
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks[1].position, Vec3::new(2.0, 0.0, 0.0));
    assert_eq!(blocks[1].world_cell, GridCell { x: 12, y: 0, z: 0 });
    assert_eq!(blocks[1].parent.as_deref(), Some("block-1"));
    let mut script = GameScript::new(source(
        r#"
        local parent=engine.create_block(definition)
        engine.default_scene.spawn(parent,{cell={x=10,y=0,z=0}})
        engine.default_scene.spawn(engine.create_block(definition),{parent=parent,cell={x=0,y=0,z=0}})
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap_err().contains("점유"));
}

#[test]
fn click_can_spawn_subscribe_and_color_an_instance_before_its_first_input() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            local child=engine.create_block(definition)
            engine.default_scene.spawn(child,{cell={x=2,y=0,z=0}})
            child.set_color({r=0,g=1,b=0})
            child.subscribe("click",function(event) event.target.set_color({r=1,g=0,b=0}) end)
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns.len(), 1);
    assert!(changes.colors.is_empty());
    assert_eq!(changes.spawns[0].color, [0.0, 1.0, 0.0]);
    assert!(script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [1.0, 0.0, 0.0]
    );
}

#[test]
fn a_callback_failure_discards_spawns_and_colors_and_stops_the_script() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            block.set_color({r=1,g=0,b=0})
            engine.default_scene.spawn(engine.create_block(definition),{cell={x=2,y=0,z=0}})
            missing_function()
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").is_err());
    assert!(script.state.borrow().commands.is_empty());
    assert!(!script.has_click_handler("block-1"));
    assert!(click(&mut script, "block-1").is_err());
}

#[test]
fn instance_and_constructor_limits_cover_host_allocations() {
    for (body, limit) in [
        (
            "for i=1,LIMIT do engine.default_scene.spawn(engine.create_block(definition),{cell={x=i,y=0,z=0}}) end",
            MAX_COMMANDS,
        ),
        (
            "for i=1,LIMIT do engine.create_box_model({size={x=1,y=1,z=1},color={r=0,g=0,b=1}}) end",
            MAX_MODELS,
        ),
    ] {
        let mut script =
            GameScript::new(source(&body.replace("LIMIT", &(limit + 1).to_string()))).unwrap();
        assert!(script.spawn().is_err());
    }
}

#[test]
fn omitted_model_transforms_default_to_identity_and_offset_is_optional() {
    let mut script =
        GameScript::new(SOURCE.replace("model_offset={x=0.5,y=1,z=0.5},", "")).unwrap();
    let blocks = script.spawn().unwrap();
    let definition = &blocks[0].definition;
    assert_eq!(definition.model_offset, Vec3::ZERO);
    assert_eq!(definition.model_scale, Vec3::ONE);
    assert_eq!(definition.model_rotation, Quat::IDENTITY);
}

#[test]
fn partial_initial_transforms_are_copied_without_changing_grid_occupancy() {
    let mut script = GameScript::new(SOURCE.replace(
        "model_offset={x=0.5,y=1,z=0.5}",
        "model_offset={x=0.5},model_scale={y=2},model_rotation={y=90}",
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    let definition = &blocks[0].definition;
    assert_eq!(definition.model_offset, Vec3::new(0.5, 0.0, 0.0));
    assert_eq!(definition.model_scale, Vec3::new(1.0, 2.0, 1.0));
    assert!((definition.model_rotation * Vec3::X).abs_diff_eq(Vec3::NEG_Z, 0.00001));
    assert_eq!(blocks[0].world_cell, GridCell { x: 0, y: 0, z: 0 });
    assert_eq!(
        definition.occupied_cells,
        vec![GridCell { x: 0, y: 0, z: 0 }, GridCell { x: 0, y: 1, z: 0 }]
    );
}

#[test]
fn invalid_initial_transforms_are_rejected_instead_of_using_defaults() {
    for option in [
        "model_offset=false",
        "model_offset={x='1'}",
        "model_scale={y=0}",
        "model_scale={x=-1}",
        "model_scale={x=0.000001}",
        "model_scale={x=101}",
        "model_rotation={z=0/0}",
        "model_rotation={y=360001}",
    ] {
        let source = SOURCE.replace("model_offset={x=0.5,y=1,z=0.5}", option);
        let mut script = GameScript::new(source).unwrap();
        assert!(script.spawn().is_err(), "{option}");
    }
}

#[test]
fn creating_an_instance_does_not_place_it_or_reserve_cells() {
    let mut script = GameScript::new(source(
        r#"
        local block = engine.create_block(definition)
        block.set_color({r=1,g=0,b=0})
        block.subscribe("click",function() missing_function() end)
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap().is_empty());
    let state = script.state.borrow();
    assert_eq!(state.instances.len(), 1);
    assert!(state.blocks.is_empty());
    assert!(state.placements.is_empty());
    assert!(state.occupied.is_empty());
    assert!(state.commands.is_empty());
    drop(state);
    assert!(!script.has_click_handler("block-1"));
}

#[test]
fn spawning_places_the_existing_instance_with_its_prepared_color_and_subscription() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        block.set_color({r=1,g=0,b=0})
        block.subscribe("click",function(event)
            if event.target ~= block then missing_function() end
            block.set_color({r=0,g=1,b=0})
        end)
        local result=engine.default_scene.spawn(block,{cell={x=2,y=0,z=0}})
        if result ~= nil then missing_function() end
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    assert_eq!(blocks[0].id, "block-1");
    assert_eq!(blocks[0].position, Vec3::new(2.0, 0.0, 0.0));
    assert_eq!(blocks[0].color, [1.0, 0.0, 0.0]);
    assert_eq!(script.state.borrow().instances.len(), 1);
    assert_eq!(
        click(&mut script, "block-1").unwrap().colors[0].color,
        [0.0, 1.0, 0.0]
    );
}

#[test]
fn an_unplaced_instance_can_be_spawned_by_a_later_click_without_creating_another() {
    let mut script = GameScript::new(source(
        r#"
        local root=engine.create_block(definition)
        engine.default_scene.spawn(root,{cell={x=0,y=0,z=0}})
        local block=engine.create_block(definition)
        block.subscribe("click",function(event)
            if event.target ~= block then missing_function() end
            event.stop_propagation()
            block.set_color({r=1,g=0,b=0})
        end)
        root.subscribe("click",function() engine.default_scene.spawn(block,{cell={x=2,y=0,z=0},parent=root}) end)
    "#,
    ))
    .unwrap();
    assert_eq!(script.spawn().unwrap().len(), 1);
    assert!(!script.has_click_handler("block-2"));
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.spawns[0].id, "block-2");
    assert_eq!(script.state.borrow().instances.len(), 2);
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [1.0, 0.0, 0.0]
    );
}

#[test]
fn repeated_spawn_requests_reject_the_duplicate_without_reserving_another_cell() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function() engine.default_scene.spawn(block,{cell={x=2,y=0,z=0}}) end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("이미 스폰")
    );
    let state = script.state.borrow();
    assert_eq!(state.instances.len(), 1);
    assert_eq!(state.placements.len(), 1);
    assert_eq!(state.occupied.len(), 2);
    assert!(state.commands.is_empty());
}

#[test]
fn spawning_requires_an_instance_and_an_already_spawned_parent() {
    for body in [
        "definition.spawn({cell={x=0,y=0,z=0}})",
        "local invalid={};invalid.spawn({cell={x=0,y=0,z=0}})",
        "local parent=engine.create_block(definition);local child=engine.create_block(definition);engine.default_scene.spawn(child,{parent=parent,cell={x=2,y=0,z=0}})",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
        assert!(script.state.borrow().occupied.is_empty());
    }
}

#[test]
fn unplaced_instances_share_the_creation_limit_and_are_released_at_shutdown() {
    let body = format!(
        "for i=1,{} do engine.create_block(definition) end",
        MAX_COMMANDS + 1
    );
    let mut script = GameScript::new(source(&body)).unwrap();
    assert!(script.spawn().is_err());
    assert_eq!(script.state.borrow().instances.len(), MAX_COMMANDS);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(script.state.borrow().instances.is_empty());
}

#[test]
fn a_failed_spawn_keeps_the_created_instance_without_reserving_more_cells() {
    let mut script = GameScript::new(source(
        r#"
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
        engine.default_scene.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap_err().contains("점유"));
    let state = script.state.borrow();
    assert_eq!(state.instances.len(), 2);
    assert_eq!(state.occupied.len(), 2);
    assert!(state.commands.is_empty());
}

#[test]
fn spawning_rejects_an_instance_from_another_engine() {
    let other = GameScript::new("return function() end".into()).unwrap();
    let mut script = GameScript::new(source(
        "engine.default_scene.spawn(foreign,{cell={x=0,y=0,z=0}})",
    ))
    .unwrap();
    let handle = script
        .lua
        .create_userdata(BlockHandle {
            id: "block-1".into(),
            state: other.state.clone(),
        })
        .unwrap();
    script.lua.globals().raw_set("foreign", handle).unwrap();
    assert!(script.spawn().unwrap_err().contains("다른 엔진"));
    assert!(script.state.borrow().instances.is_empty());
    assert!(script.state.borrow().occupied.is_empty());
}

#[test]
fn a_captured_spawn_function_remains_bound_to_its_scene() {
    let mut script = GameScript::new(source(
        r#"
        local first=engine.create_block(definition)
        local second=engine.create_block(definition)
        local spawn_first=engine.default_scene.spawn
        local second_scene=engine.create_scene()
        local spawn_second=second_scene.spawn
        spawn_first(first,{cell={x=0,y=0,z=0}})
        spawn_second(second,{cell={x=2,y=0,z=0}})
        if engine.spawn_block ~= nil then missing_function() end
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 2);
    assert_eq!(blocks[0].id, "block-1");
    assert_eq!(blocks[0].position, Vec3::ZERO);
    assert_eq!(blocks[1].id, "block-2");
    assert_eq!(blocks[1].position, Vec3::new(2.0, 0.0, 0.0));
    assert_ne!(blocks[0].scene, blocks[1].scene);
    assert_eq!(script.state.borrow().instances.len(), 2);
}

#[test]
fn a_typed_plain_definition_is_passed_directly_to_create_block() {
    let mut script=GameScript::new(r#"return function()
        local model=engine.create_box_model({size={x=1,y=1,z=1},color={r=0,g=0,b=1}})
        type BlockDefinition = {model: typeof(model),occupied_cells: {{x:number,y:number,z:number}}}
        local definition: BlockDefinition = {model=model,occupied_cells={{x=0,y=0,z=0}}}
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        if engine.define_block ~= nil or engine.instantiate_block ~= nil or engine.instantiate_and_spawn_block ~= nil then missing_function() end
    end"#.into()).unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    assert_eq!(blocks[0].color, [0.0, 0.0, 1.0]);
}

#[test]
fn unplaced_instances_keep_a_snapshot_of_nested_definition_values() {
    let mut script = GameScript::new(source(
        r#"
        definition.model_scale={x=2}
        definition.model_rotation={y=90}
        local block=engine.create_block(definition)
        definition.occupied_cells[1].x=9
        definition.model_offset.x=99
        definition.model_scale.x=3
        definition.model_rotation.y=180
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    let definition = &blocks[0].definition;
    assert_eq!(definition.model_offset, Vec3::new(0.5, 1.0, 0.5));
    assert_eq!(definition.model_scale, Vec3::new(2.0, 1.0, 1.0));
    assert_eq!(definition.occupied_cells[0], GridCell { x: 0, y: 0, z: 0 });
    assert!((definition.model_rotation * Vec3::X).abs_diff_eq(Vec3::NEG_Z, 0.00001));
}

#[test]
fn unknown_fields_and_the_old_wrapper_are_rejected_at_creation() {
    for body in [
        "definition.model_ofset={x=1};engine.create_block(definition)",
        "definition.model_offset.extra=true;engine.create_block(definition)",
        "definition.occupied_cells[1].extra=true;engine.create_block(definition)",
        "engine.create_block({definition=definition})",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
        assert!(script.state.borrow().instances.is_empty());
    }
}

#[test]
fn definition_objects_with_metatables_are_rejected() {
    let mut script = GameScript::new(source(
        "attach_metatable(definition);engine.create_block(definition)",
    ))
    .unwrap();
    let attach = script
        .lua
        .create_function(|lua, table: Table| table.set_metatable(Some(lua.create_table()?)))
        .unwrap();
    script
        .lua
        .globals()
        .raw_set("attach_metatable", attach)
        .unwrap();
    assert!(script.spawn().unwrap_err().contains("메타테이블"));
    assert!(script.state.borrow().instances.is_empty());
}

#[test]
fn default_scene_is_created_automatically_and_spawns_an_existing_instance() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        if not scene.is_active then missing_function() end
        local block=engine.create_block(definition)
        scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function(event) event.target.set_color({r=1,g=0,b=0}) end)
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    assert_eq!(blocks[0].id, "block-1");
    assert_eq!(
        click(&mut script, "block-1").unwrap().colors[0].color,
        [1.0, 0.0, 0.0]
    );
}

#[test]
fn scenes_isolate_occupancy_and_keep_subscriptions_when_switching_back() {
    let mut script = GameScript::new(source(
        r#"
        local home=engine.default_scene
        local room=engine.create_scene()
        if not home.is_active or room.is_active or home==room then missing_function() end
        local first=engine.create_block(definition)
        home.spawn(first,{cell={x=0,y=0,z=0}})
        local second=engine.create_block(definition)
        room.spawn(second,{cell={x=0,y=0,z=0}})
        local count=0
        first.subscribe("click",function()
            count+=1
            first.set_color({r=count/2,g=0,b=0})
            room.activate()
        end)
        second.subscribe("click",function() home.activate() end)
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_ne!(blocks[0].scene, blocks[1].scene);
    assert_eq!(script.state.borrow().occupied.len(), 4);
    assert!(script.has_click_handler("block-1"));
    assert!(!script.has_click_handler("block-2"));
    let first = click(&mut script, "block-1").unwrap();
    assert_eq!(first.active_scene, Some(blocks[1].scene));
    assert_eq!(first.colors[0].color, [0.5, 0., 0.]);
    assert!(!script.has_click_handler("block-1"));
    assert!(script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-2").unwrap().active_scene,
        Some(blocks[0].scene)
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap().colors[0].color,
        [1., 0., 0.]
    );
}

#[test]
fn scenes_reject_cross_scene_parents_and_duplicate_occupancy() {
    for body in [
        "room.spawn(block,{cell={x=3,y=0,z=0},parent=parent})",
        "home.spawn(block,{cell={x=0,y=0,z=0}})",
    ] {
        let mut script = GameScript::new(source(&format!(
            r#"
            local home=engine.default_scene
            local room=engine.create_scene()
            local parent=engine.create_block(definition)
            home.spawn(parent,{{cell={{x=0,y=0,z=0}}}})
            local block=engine.create_block(definition)
            {body}
        "#
        )))
        .unwrap();
        assert!(script.spawn().is_err(), "{body}");
    }
}

#[test]
fn scene_creation_and_activation_are_batched_with_click_commands() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            local room=engine.create_scene()
            room.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
            room.activate()
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.scenes.len(), 1);
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.active_scene, Some(changes.scenes[0]));
    assert_eq!(changes.spawns[0].scene, changes.scenes[0]);
}

#[test]
fn failed_scene_changes_discard_the_batch_and_stop_the_script() {
    let mut script = GameScript::new(source(
        r#"
        local block=engine.create_block(definition)
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            local room=engine.create_scene()
            room.spawn(engine.create_block(definition),{cell={x=0,y=0,z=0}})
            room.activate()
            missing_function()
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").is_err());
    assert!(script.state.borrow().commands.is_empty());
    assert!(!script.has_click_handler("block-1"));
}

#[test]
fn scenes_are_readonly_and_the_old_spawn_apis_are_absent() {
    for body in [
        "engine.default_scene.is_active=false",
        "engine.default_scene.spawn=function() end",
        "local block=engine.create_block(definition);block.spawn({cell={x=0,y=0,z=0}})",
        "engine.create_and_spawn(definition,{cell={x=0,y=0,z=0}})",
        "engine.default_scene.create_and_spawn(definition,{cell={x=0,y=0,z=0}})",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
    }
}

#[test]
fn scene_limits_include_default_and_shutdown_releases_all_scenes() {
    let mut script =
        GameScript::new("return function() for i=1,15 do engine.create_scene() end end".into())
            .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.scene_snapshot().scenes.len(), 16);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(script.scene_snapshot().scenes.is_empty());
    let mut script =
        GameScript::new("return function() for i=1,16 do engine.create_scene() end end".into())
            .unwrap();
    assert!(script.spawn().unwrap_err().contains("16"));
}

#[test]
fn despawn_releases_cells_and_respawn_keeps_identity_color_and_subscriptions() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local control=engine.create_block(definition)
        scene.spawn(control,{cell={x=-3,y=0,z=0}})
        local block=engine.create_block(definition)
        scene.spawn(block,{cell={x=0,y=0,z=0}})
        local count=0
        block.subscribe("click",function(event)
            if event.target~=block then missing_function() end
            count+=1
            block.set_color({r=count/2,g=0,b=0})
        end)
        local placed=true
        control.subscribe("click",function()
            if placed then scene.despawn(block) else scene.spawn(block,{cell={x=0,y=0,z=0}}) end
            placed=not placed
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.5, 0., 0.]
    );
    let removed = click(&mut script, "block-1").unwrap();
    assert_eq!(removed.despawns, vec!["block-2"]);
    assert!(!script.has_click_handler("block-2"));
    assert_eq!(script.state.borrow().occupied.len(), 2);
    let restored = click(&mut script, "block-1").unwrap();
    assert_eq!(restored.spawns[0].id, "block-2");
    assert_eq!(restored.spawns[0].color, [0.5, 0., 0.]);
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [1., 0., 0.]
    );
    assert_eq!(script.state.borrow().instances.len(), 2);
}

#[test]
fn subtree_relocation_keeps_relative_cells_and_rebuilds_the_event_route() {
    let mut script = GameScript::new(source(
        r#"
        local home=engine.default_scene
        local room=engine.create_scene()
        local parent=engine.create_block(definition)
        home.spawn(parent,{cell={x=0,y=0,z=0}})
        local child=engine.create_block(definition)
        home.spawn(child,{parent=parent,cell={x=2,y=0,z=0}})
        parent.subscribe("click",function(event)
            if event.target==parent then
                home.despawn(parent)
                room.spawn(parent,{cell={x=10,y=0,z=0}})
                room.activate()
            else parent.set_color({r=1,g=0,b=0}) end
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, vec!["block-1", "block-2"]);
    assert_eq!(changes.spawns.len(), 2);
    assert_eq!(changes.spawns[1].parent.as_deref(), Some("block-1"));
    assert_eq!(changes.spawns[1].world_cell, GridCell { x: 12, y: 0, z: 0 });
    assert_eq!(changes.spawns[0].scene, changes.spawns[1].scene);
    assert!(script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].target,
        "block-1"
    );
    assert_eq!(script.state.borrow().occupied.len(), 4);
}

#[test]
fn pending_spawns_and_colors_are_normalized_before_rendering() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local block=engine.create_block(definition)
        scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            block.set_color({r=1,g=0,b=0})
            scene.despawn(block)
            scene.spawn(block,{cell={x=2,y=0,z=0}})
            scene.despawn(block)
            scene.spawn(block,{cell={x=4,y=0,z=0}})
            block.set_color({r=0,g=1,b=0})
            local temporary=engine.create_block(definition)
            scene.spawn(temporary,{cell={x=0,y=0,z=0}})
            scene.despawn(temporary)
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.spawns[0].position, Vec3::new(4., 0., 0.));
    assert_eq!(changes.spawns[0].color, [0., 1., 0.]);
    assert!(changes.colors.is_empty());
    assert_eq!(changes.despawns, vec!["block-1", "block-2"]);
}

#[test]
fn entry_despawn_can_leave_an_empty_world_and_is_idempotent() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local block=engine.create_block(definition)
        scene.spawn(block,{cell={x=0,y=0,z=0}})
        scene.despawn(block)
        scene.despawn(block)
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap().is_empty());
    assert!(script.state.borrow().occupied.is_empty());
    assert_eq!(script.state.borrow().instances.len(), 1);
}

#[test]
fn despawn_rejects_the_wrong_scene_and_discards_a_failed_callback_batch() {
    for body in [
        "room.despawn(block)",
        "home.despawn(block); missing_function()",
    ] {
        let mut script = GameScript::new(source(&format!(
            r#"
            local home=engine.default_scene
            local room=engine.create_scene()
            local block=engine.create_block(definition)
            home.spawn(block,{{cell={{x=0,y=0,z=0}}}})
            block.subscribe("click",function() {body} end)
        "#
        )))
        .unwrap();
        script.spawn().unwrap();
        assert!(click(&mut script, "block-1").is_err());
        assert!(script.state.borrow().commands.is_empty());
        assert!(!script.has_click_handler("block-1"));
    }
}

#[test]
fn descendant_placement_is_validated_before_any_part_of_the_tree_is_respawned() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local parent=engine.create_block(definition)
        scene.spawn(parent,{cell={x=0,y=0,z=0}})
        local child=engine.create_block(definition)
        scene.spawn(child,{parent=parent,cell={x=2,y=0,z=0}})
        scene.spawn(engine.create_block(definition),{cell={x=12,y=0,z=0}})
        parent.subscribe("click",function()
            scene.despawn(parent)
            scene.spawn(parent,{cell={x=10,y=0,z=0}})
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").unwrap_err().contains("점유"));
    let state = script.state.borrow();
    assert!(!state.blocks.contains("block-1"));
    assert!(!state.blocks.contains("block-2"));
    assert_eq!(state.occupied.len(), 2);
}

#[test]
fn despawn_keeps_the_current_click_path_but_removes_future_input() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local parent=engine.create_block(definition)
        scene.spawn(parent,{cell={x=0,y=0,z=0}})
        local child=engine.create_block(definition)
        scene.spawn(child,{parent=parent,cell={x=2,y=0,z=0}})
        child.subscribe("click",function() scene.despawn(child) end)
        child.subscribe("click",function() parent.set_color({r=1,g=0,b=0}) end)
        parent.subscribe("click",function() parent.set_color({r=0,g=1,b=0}) end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.despawns, vec!["block-2"]);
    assert_eq!(changes.colors.len(), 2);
    assert_eq!(changes.colors[1].color, [0., 1., 0.]);
    assert!(!script.has_click_handler("block-2"));
    assert!(script.has_click_handler("block-1"));
}

#[test]
fn despawn_rejects_foreign_instances_and_methods_remain_bound_to_the_scene() {
    let other = GameScript::new("return function() end".into()).unwrap();
    let mut foreign = GameScript::new(source("engine.default_scene.despawn(foreign)")).unwrap();
    let handle = foreign
        .lua
        .create_userdata(BlockHandle {
            id: "block-1".into(),
            state: other.state.clone(),
        })
        .unwrap();
    foreign.lua.globals().set("foreign", handle).unwrap();
    assert!(foreign.spawn().unwrap_err().contains("다른 엔진"));

    let mut script = GameScript::new(source(
        r#"
        local home=engine.default_scene
        local room=engine.create_scene()
        local block=engine.create_block(definition)
        home.spawn(block,{cell={x=0,y=0,z=0}})
        local remove=home.despawn
        local unused=room.despawn
        remove(block)
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap().is_empty());
}

#[test]
fn command_limit_rejects_despawn_before_mutating_placement() {
    let body = source(
        r#"
        local scene=engine.default_scene
        local block=engine.create_block(definition)
        scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function()
            for i=1,16 do block.set_color({r=1,g=0,b=0}) end
            scene.despawn(block)
        end)
    "#,
    );
    let mut script =
        GameScript::new(body.replace("for i=1,16", &format!("for i=1,{MAX_COMMANDS}"))).unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").unwrap_err().contains("명령"));
    assert!(script.state.borrow().blocks.contains("block-1"));
    assert_eq!(script.state.borrow().occupied.len(), 2);
}
