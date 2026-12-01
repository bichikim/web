use super::*;

fn counts(script: &GameScript) -> (usize, usize, usize) {
    let state = script.state.borrow();
    (
        state.component_spawns,
        state.spawn_runs,
        state.spawn_cleanups,
    )
}

#[test]
fn spawn_scope_restarts_without_recreating_component_state_or_component_effects() {
    let mut script = GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(false)
        local mounts,component_cleanups=0,0
        local Target=engine.component(function()
            local count,set_count=engine.create_signal(0)
            engine.on_mount(function() mounts+=1 end)
            engine.on_cleanup(function() component_cleanups+=1 end)
            engine.create_effect(function() local value=count() engine.on_cleanup(function() end) end)
            return engine.block(model,{cell={x=2,y=0,z=0},placed=placed,
                occupied_cells={{x=0,y=0,z=0}},color=function() return {r=count()/10,g=0,b=0} end,
                on_spawn=function(block)
                    if block.id~="block-2" or mounts~=1 then wrong_spawn_handle_or_mount_repeated() end
                    local dispose=block.subscribe("click",function(event)
                        event.stop_propagation() set_count(count()+1)
                    end)
                    engine.on_cleanup(dispose)
                end})
        end)
        engine.on_cleanup(function() if mounts~=1 or component_cleanups~=1 then component_lifetime_is_wrong() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            if component_cleanups~=0 then placed_disposed_component() end
            set_placed(not placed())
        end},Target()))
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 1);
    assert_eq!(counts(&script), (0, 0, 0));
    let restored = click(&mut script, "block-1").unwrap();
    assert_eq!(restored.spawns[0].id, "block-2");
    assert_eq!(counts(&script), (1, 1, 0));
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.1, 0., 0.]
    );
    assert_eq!(script.state.borrow().active_handlers, 2);
    let effects = script.effect_preview();
    assert_eq!(click(&mut script, "block-1").unwrap().despawns, ["block-2"]);
    assert_eq!(counts(&script), (0, 1, 1));
    assert_eq!(script.state.borrow().active_handlers, 1);
    assert!(!script.has_click_handler("block-2"));
    assert_eq!(script.effect_preview(), effects);
    let restored = click(&mut script, "block-1").unwrap();
    assert_eq!(restored.spawns[0].id, "block-2");
    assert_eq!(restored.spawns[0].color, [0.1, 0., 0.]);
    assert_eq!(counts(&script), (1, 2, 1));
    assert_eq!(script.state.borrow().active_handlers, 2);
    assert_eq!(script.state.borrow().component_runs, 1);
    assert_eq!(script.effect_preview(), effects);
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.2, 0., 0.]
    );
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(counts(&script), (0, 2, 2));
}

#[test]
fn placement_hooks_run_child_first_after_commit_and_before_component_mount() {
    let mut script = GameScript::new(source(r#"
        local trace=""
        local placed,set_placed=engine.create_signal(true)
        local Body=engine.component(function()
            engine.on_mount(function() if trace~="CP" then mount_ran_before_spawn() end trace..="M" end)
            engine.on_cleanup(function() if trace~="CPMcpCPcp" then final_cleanup_order_is_wrong() end end)
            return engine.block(model,{placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function(block)
                    trace..="P"
                    return function() trace..="p" end
                end},engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                    on_spawn=function(block)
                        trace..="C"
                        engine.on_cleanup(function() trace..="c" end)
                    end}))
        end)
        return engine.mount({engine.block(model,{cell={x=4,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
            on_click=function() set_placed(not placed()) end}),Body()})
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(counts(&script), (2, 2, 0));
    assert_eq!(click(&mut script, "block-1").unwrap().despawns.len(), 2);
    assert_eq!(counts(&script), (0, 2, 2));
    assert_eq!(click(&mut script, "block-1").unwrap().spawns.len(), 2);
    assert_eq!(counts(&script), (2, 4, 2));
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(counts(&script), (0, 4, 4));
}

#[test]
fn movement_color_reorder_and_final_batch_value_do_not_restart_placement() {
    let mut script = GameScript::new(source(
        r#"
        local placed,set_placed=engine.create_signal(true)
        local x,set_x=engine.create_signal(2)
        local children,set_children=engine.create_signal({})
        local setups,cleanups=0,0
        local target=engine.block(model,{cell=function() return {x=x(),y=0,z=0} end,
            placed=placed,occupied_cells={{x=0,y=0,z=0}},
            color=function() return {r=x()/10,g=0,b=0} end,
            on_spawn=function() setups+=1 return function() cleanups+=1 end end})
        local other=engine.block(model,{cell={x=6,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        set_children({target,other})
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            if setups~=1 or cleanups~=0 then placement_restarted() end
            engine.batch(function() set_placed(false) set_placed(true) end)
            set_x(3) set_children({other,target})
        end},children))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.moves.len(), 1);
    assert_eq!(changes.colors.len(), 1);
    assert_eq!(counts(&script), (1, 1, 0));
    click(&mut script, "block-1").unwrap();
    assert_eq!(counts(&script), (1, 1, 0));
}

#[test]
fn when_recreates_the_placement_scope_and_shutdown_does_not_cleanup_it_twice() {
    let mut script = GameScript::new(source(r#"
        local show,set_show=engine.create_signal(true)
        local setups,cleanups=0,0
        local Target=engine.component(function()
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function(block)
                    setups+=1
                    if (setups==1 and block.id~="block-2") or (setups==2 and block.id~="block-3") then wrong_instance() end
                    engine.on_cleanup(function() cleanups+=1 end)
                end})
        end)
        engine.on_cleanup(function() if setups~=2 or cleanups~=2 then cleanup_count_is_wrong() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_show(not show()) end},
            engine.when(show,Target())))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(counts(&script), (0, 1, 1));
    assert_eq!(
        click(&mut script, "block-1").unwrap().spawns[0].id,
        "block-3"
    );
    assert_eq!(counts(&script), (1, 2, 1));
    click(&mut script, "block-1").unwrap();
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(counts(&script), (0, 2, 2));
}

#[test]
fn invalid_initial_layout_does_not_run_hooks() {
    let mut script = GameScript::new(source(r#"
        return engine.mount({
            engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_spawn=function() hook_must_not_run() end}),
            engine.block(model,{occupied_cells={{x=0,y=0,z=0}}})
        })
    "#)).unwrap();
    assert!(script.spawn().unwrap_err().contains("이미 점유된"));
    assert_eq!(counts(&script), (0, 0, 0));
}

#[test]
fn invalid_reactivation_keeps_existing_placement_resources_until_shutdown() {
    let mut script = GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(false)
        local done=0
        engine.on_cleanup(function() if done~=1 then existing_resource_not_cleaned() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(true) end},{
            engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function() invalid_hook_executed() end}),
            engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function() return function() done+=1 end end}),
        }))
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(counts(&script), (1, 1, 0));
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("이미 점유된")
    );
    assert_eq!(counts(&script), (1, 1, 0));
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(counts(&script), (0, 1, 1));
}

#[test]
fn cleanup_failure_still_releases_other_placement_scopes_and_registered_cleanups() {
    let mut script = GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        local cleaned=0
        engine.on_cleanup(function() if cleaned~=3 then cleanup_was_skipped() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(false) end},{
            engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function()
                    engine.on_cleanup(function() cleaned+=1 end)
                    engine.on_cleanup(function() cleanup_failure() end)
                    engine.on_cleanup(function() cleaned+=1 end)
                end}),
            engine.block(model,{cell={x=4,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function() return function() cleaned+=1 end end}),
        }))
    "#)).unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").is_err());
    assert_eq!(counts(&script), (0, 2, 2));
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn setup_failure_releases_resources_already_registered_in_that_placement() {
    let mut script = GameScript::new(source(r#"
        local cleaned=0
        engine.on_cleanup(function() if cleaned~=1 then partial_setup_leaked() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_spawn=function(block)
            engine.on_cleanup(function() cleaned+=1 end)
            engine.on_cleanup(block.subscribe("click",function() end))
            setup_failure()
        end}))
    "#)).unwrap();
    assert!(script.spawn().is_err());
    assert_eq!(counts(&script), (0, 1, 1));
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn spawn_scoped_effects_and_signals_end_on_despawn_and_restart_on_replacement() {
    let mut script = GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        local value,set_value=engine.create_signal(0)
        local Body=engine.component(function()
            engine.create_effect(function() local current=value() engine.on_cleanup(function() end) end)
            return engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function()
                    local local_value=engine.create_signal(10)
                    engine.create_effect(function()
                        local current=value()+local_value()
                        engine.on_cleanup(function() end)
                    end)
                end})
        end)
        local step=0
        return engine.mount({engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_placed(false)
            elseif step==2 then set_value(1)
            else set_placed(true) end
        end}),Body()})
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().component_effects, 2);
    assert_eq!(script.state.borrow().component_signals, 3);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_effects, 1);
    assert_eq!(script.state.borrow().component_signals, 2);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 3);
    assert_eq!(script.state.borrow().effect_cleanups, 2);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 4);
    assert_eq!(script.state.borrow().component_effects, 2);
    assert_eq!(script.state.borrow().component_signals, 3);
    assert_eq!(counts(&script), (1, 2, 1));
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().component_signals, 0);
}

#[test]
fn spawn_hook_state_changes_settle_before_effects_and_cleanup_the_transient_placement() {
    let mut script = GameScript::new(source(
        r#"
        local placed,set_placed=engine.create_signal(true)
        local cleaned=0
        engine.on_cleanup(function() if cleaned~=1 then transient_resource_leaked() end end)
        return engine.mount(engine.block(model,{placed=placed,occupied_cells={{x=0,y=0,z=0}},
            on_spawn=function()
                engine.on_cleanup(function() cleaned+=1 end)
                engine.create_effect(function() cancelled_effect_ran() end)
                set_placed(false)
            end}))
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap().is_empty());
    assert_eq!(counts(&script), (0, 1, 1));
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_runs, 0);
    assert!(script.block_orders().is_empty());
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn on_spawn_validates_the_callback_and_cleanup_return_type() {
    for value in ["true", "1", "{}", "function() return true end"] {
        let mut script = GameScript::new(source(&format!(
            "return engine.mount(engine.block(model,{{occupied_cells={{{{x=0,y=0,z=0}}}},on_spawn={value}}}))"
        ))).unwrap();
        assert!(script.spawn().unwrap_err().contains("on_spawn"));
        assert_eq!(counts(&script).0, 0);
    }
}
