use super::*;

#[test]
fn when_defers_creation_cleans_the_old_scope_and_recreates_initial_state() {
    let mut script=GameScript::new(source(r#"
        local show,set_show=engine.create_signal(false)
        local cleaned=0
        local Child=engine.component(function()
            local count,set_count=engine.create_signal(0)
            engine.on_cleanup(function() cleaned+=1 end)
            engine.create_effect(function()
                local current=count()
                engine.on_cleanup(function() end)
            end)
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=count()/10,g=0,b=0} end,
                on_click=function(event) event.stop_propagation() set_count(count()+1) end})
        end)
        engine.on_cleanup(function() if cleaned~=2 then component_cleanup_count_is_wrong() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_show(not show()) end},
            engine.when(show,Child())))
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 1);
    assert_eq!(script.state.borrow().component_runs, 0);
    let first = click(&mut script, "block-1").unwrap();
    assert_eq!(first.spawns[0].id, "block-2");
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.1, 0., 0.]
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert_eq!(script.state.borrow().instances.len(), 1);
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_cleanups, 2);
    assert!(!script.has_click_handler("block-2"));
    let second = click(&mut script, "block-1").unwrap();
    assert_eq!(second.spawns[0].id, "block-3");
    assert_eq!(second.spawns[0].color, [0., 0., 0.]);
    assert_eq!(script.state.borrow().component_runs, 2);
    assert_eq!(
        click(&mut script, "block-3").unwrap().colors[0].color,
        [0.1, 0., 0.]
    );
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn placed_preserves_instance_handlers_effects_and_hidden_state_updates() {
    let mut script=GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        local cell,set_cell=engine.create_signal({x=2,y=0,z=0})
        local set_child,cleaned
        cleaned=0
        local Child=engine.component(function()
            local count,set_count=engine.create_signal(0)
            set_child=set_count
            engine.on_cleanup(function() cleaned+=1 end)
            engine.create_effect(function() local value=count() engine.on_cleanup(function() end) end)
            return engine.block(model,{cell=cell,placed=placed,occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=count()/10,g=0,b=0} end,
                on_click=function(event) event.stop_propagation() set_count(count()+1) end})
        end)
        local step=0
        engine.on_cleanup(function() if cleaned~=1 then component_cleanup_count_is_wrong() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            if cleaned~=0 then placed_disposed_component() end
            step+=1
            if step==1 then set_placed(false)
            elseif step==2 then set_child(2) set_cell({x=3,y=0,z=0})
            else set_placed(true) end
        end},Child()))
    "#)).unwrap();
    script.spawn().unwrap();
    let handlers = script.state.borrow().event_nodes["block-2"]
        .live
        .keys()
        .copied()
        .collect::<Vec<_>>();
    click(&mut script, "block-2").unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert_eq!(script.state.borrow().instances.len(), 2);
    assert_eq!(script.state.borrow().active_handlers, 2);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    assert!(!script.has_click_handler("block-2"));
    assert!(!script.state.borrow().placements.contains_key("block-2"));
    assert!(
        !script
            .state
            .borrow()
            .occupied
            .values()
            .any(|id| id == "block-2")
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(
        script.state.borrow().managed_layout["block-2"].world_cell.x,
        3
    );
    assert_eq!(
        script.state.borrow().instances["block-2"].color,
        [0.2, 0., 0.]
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns[0].id, "block-2");
    assert_eq!(changes.spawns[0].position, Vec3::new(3., 0., 0.));
    assert_eq!(changes.spawns[0].color, [0.2, 0., 0.]);
    assert_eq!(script.state.borrow().component_runs, 1);
    assert_eq!(
        script.state.borrow().event_nodes["block-2"]
            .live
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        handlers
    );
    assert!(script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.3, 0., 0.]
    );
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn unplaced_parents_gate_descendants_without_changing_their_own_placed_flags() {
    let mut script=GameScript::new(source(r#"
        local parent,set_parent=engine.create_signal(true)
        local child,set_child=engine.create_signal(true)
        local x,set_x=engine.create_signal(2)
        local step=0
        return engine.mount({
            engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
                step+=1
                if step==1 then set_parent(false)
                elseif step==2 then set_child(false) set_x(3)
                elseif step==3 then set_parent(true)
                else set_child(true) end
            end}),
            engine.block(model,{cell=function() return {x=x(),y=0,z=0} end,placed=parent,occupied_cells={{x=0,y=0,z=0}}},
                engine.block(model,{cell={x=2,y=0,z=0},placed=child,occupied_cells={{x=0,y=0,z=0}}}))
        })
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 3);
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2", "block-3"]
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    let parent = click(&mut script, "block-1").unwrap();
    assert_eq!(parent.spawns.len(), 1);
    assert_eq!(parent.spawns[0].id, "block-2");
    let child = click(&mut script, "block-1").unwrap();
    assert_eq!(child.spawns[0].id, "block-3");
    assert_eq!(child.spawns[0].world_cell.x, 5);
    assert_eq!(script.state.borrow().instances.len(), 3);
}

#[test]
fn reactivation_collision_keeps_previous_occupancy_and_hidden_metadata() {
    let mut script=GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(false)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(true) end},{
            engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}}}),
            engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}}),
        }))
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 2);
    let occupied = script.state.borrow().occupied.clone();
    let placements = script.state.borrow().placements.clone();
    let logical = script.state.borrow().managed_layout.clone();
    assert!(click(&mut script, "block-1").unwrap_err().contains("점유"));
    assert_eq!(script.state.borrow().occupied, occupied);
    assert_eq!(script.state.borrow().placements, placements);
    assert_eq!(script.state.borrow().managed_layout, logical);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn one_batch_can_release_a_cell_and_place_a_preserved_instance_in_it() {
    let mut script=GameScript::new(source(r#"
        local first,set_first=engine.create_signal(true)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_first(not first()) end},{
            engine.block(model,{cell={x=2,y=0,z=0},placed=first,occupied_cells={{x=0,y=0,z=0}}}),
            engine.block(model,{cell={x=2,y=0,z=0},placed=function() return not first() end,occupied_cells={{x=0,y=0,z=0}}}),
        }))
    "#)).unwrap();
    script.spawn().unwrap();
    for id in ["block-3", "block-2", "block-3"] {
        let changes = click(&mut script, "block-1").unwrap();
        assert_eq!(changes.spawns[0].id, id);
        assert_eq!(
            script
                .state
                .borrow()
                .occupied
                .values()
                .filter(|block| block.as_str() == id)
                .count(),
            1
        );
        assert_eq!(script.state.borrow().instances.len(), 3);
    }
}

#[test]
fn a_condition_removed_in_on_mount_leaves_no_stale_orders_or_effects() {
    let mut script=GameScript::new(source(r#"
        local show,set_show=engine.create_signal(false)
        local Child=engine.component(function()
            engine.on_mount(function() set_show(false) end)
            engine.create_effect(function() removed_effect_ran() end)
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_show(true) end},engine.when(show,Child())))
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    for order in changes.orders {
        assert!(
            order
                .parent
                .as_ref()
                .is_none_or(|id| script.state.borrow().blocks.contains(id))
        );
        assert!(
            order
                .children
                .iter()
                .all(|id| script.state.borrow().blocks.contains(id))
        );
    }
    assert_eq!(script.state.borrow().effect_runs, 0);
    assert_eq!(script.state.borrow().instances.len(), 1);
}

#[test]
fn when_cleans_keyed_lists_and_reenabling_restarts_each_key() {
    let mut script=GameScript::new(source(r#"
        local show,set_show=engine.create_signal(true)
        local rows=engine.create_signal({1,2})
        local Child=engine.component(function(props)
            local count,set_count=engine.create_signal(0)
            return engine.block(model,{cell={x=props.item()*2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=count()/10,g=0,b=0} end,
                on_click=function(event) event.stop_propagation() set_count(count()+1) end})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_show(not show()) end},
            engine.when(show,engine.for_each(rows,function(row) return row end,function(item) return Child({item=item}) end))))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-2").unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().list_entries, 0);
    assert_eq!(script.state.borrow().component_lists, 0);
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns[0].id, "block-4");
    assert_eq!(changes.spawns[0].color, [0., 0., 0.]);
    assert_eq!(script.state.borrow().list_entries, 2);
    assert_eq!(script.state.borrow().component_runs, 4);
}

#[test]
fn final_batch_conditions_do_not_destroy_scopes_and_invalid_boolean_values_are_rejected() {
    let mut script = GameScript::new(source(
        r#"
        local show,set_show=engine.create_signal(true)
        local Child=engine.component(function()
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            engine.batch(function() set_show(false) set_show(true) end)
        end},engine.when(show,Child())))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(script.state.borrow().component_runs, 1);
    for body in [
        "engine.when(1,nil)",
        "engine.when(true,function() end)",
        "engine.mount(engine.when(function() return nil end,nil))",
        "engine.mount(engine.block(model,{placed=1,occupied_cells={{x=0,y=0,z=0}}}))",
        "engine.mount(engine.block(model,{placed=function() return nil end,occupied_cells={{x=0,y=0,z=0}}}))",
    ] {
        let mut invalid = GameScript::new(source(body)).unwrap();
        assert!(invalid.spawn().is_err(), "{body}");
    }
}

#[test]
fn hidden_instances_and_external_unplaced_instances_still_count_towards_the_limit() {
    let mut script = GameScript::new(source(&format!(
        r#"
        local definition={{model=model,occupied_cells={{{{x=0,y=0,z=0}}}}}}
        for index=1,{MAX_COMMANDS} do engine.create_block(definition) end
        local blocks = {{}}
        for index=1,{declared} do
            blocks[index]=engine.Block({{model=model,placed=false,occupied_cells={{{{x=0,y=0,z=0}}}},
                children=engine.Mesh({{model=model}})}})
        end
        return engine.mount(blocks)
    "#,
        declared = (MAX_SCENE_ITEMS - MAX_COMMANDS) / 2 + 1,
    )))
    .unwrap();
    let error = script.spawn().unwrap_err();
    assert!(error.contains("씬의 블록과 노드 한도"), "{error}");
}

#[test]
fn layout_accepts_a_map_beyond_the_imperative_command_limit() {
    let mut script = GameScript::new(source(
        r#"
        local blocks = {}
        for x = 1, 24 do
            blocks[x] = engine.Block({cell={x=x,y=0,z=0}, model=model,
                occupied_cells={{x=0,y=0,z=0}}, children=engine.Mesh({model=model})})
        end
        return engine.mount(blocks)
        "#,
    ))
    .unwrap();
    let initial = script.start_layout().unwrap();
    assert_eq!(initial.spawns.len(), 24);
    assert_eq!(initial.nodes.unwrap().len(), 24);
}
