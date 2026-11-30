use super::*;

#[test]
fn effect_cleanup_runs_before_reexecution_and_before_component_cleanup() {
    let mut script = GameScript::new(source(
        r#"
        local trace=""
        local Body=engine.component(function()
            local value,set_value=engine.create_signal(0)
            engine.on_cleanup(function()
                if trace~="E0X0E2X2" then component_cleanup_order_is_wrong() end
            end)
            engine.create_effect(function()
                local current=value()
                trace..="E"..current
                engine.on_cleanup(function() trace..="X"..current end)
            end)
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
                if trace~="E0" then effect_initial_run_is_wrong() end
                engine.batch(function() set_value(1) set_value(2) end)
            end})
        end)
        return engine.mount(Body())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().effect_cleanups, 0);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_runs, 1);
    assert_eq!(script.state.borrow().effect_runs, 2);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_cleanups, 2);
}

#[test]
fn untrack_preserves_values_cleanup_ownership_and_dynamic_dependencies() {
    let mut script = GameScript::new(source(
        r#"
        local branch,set_branch=engine.create_signal(true)
        local a,set_a=engine.create_signal(0)
        local b,set_b=engine.create_signal(0)
        local noise,set_noise=engine.create_signal(0)
        engine.create_effect(function()
            local first,gap,last=engine.untrack(function()
                engine.on_cleanup(function() end)
                return noise(),nil,"end"
            end)
            if first==nil or gap~=nil or last~="end" then untrack_lost_return_values() end
            local selected=if branch() then a() else b()
        end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_noise(1) set_b(1)
            elseif step==2 then set_a(1)
            elseif step==3 then set_branch(false)
            elseif step==4 then set_a(2)
            else set_b(2) end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    for expected_runs in [1, 2, 3, 3, 4] {
        click(&mut script, "block-1").unwrap();
        assert_eq!(script.state.borrow().effect_runs, expected_runs);
        assert_eq!(script.state.borrow().effect_cleanups, expected_runs - 1);
    }
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().effect_cleanups, 4);
}

#[test]
fn pending_child_effect_is_cancelled_when_the_same_action_removes_its_component() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local children,set_children=engine.create_signal({})
        local Child=engine.component(function()
            engine.on_cleanup(function() end)
            engine.create_effect(function()
                if value()~=0 then removed_child_effect_ran_again() end
                engine.on_cleanup(function() end)
            end)
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        set_children({Child()})
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_value(1)
            set_children({})
        end},children))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
}

#[test]
fn nested_effects_cleanup_old_children_before_evaluating_new_ones() {
    let mut script = GameScript::new(source(
        r#"
        local a,set_a=engine.create_signal(0)
        local b,set_b=engine.create_signal(0)
        engine.create_effect(function()
            local generation=a()
            engine.on_cleanup(function() end)
            engine.create_effect(function()
                local value=b()
                if generation~=a() then stale_nested_effect_ran() end
                engine.on_cleanup(function() end)
            end)
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_b(1)
            set_a(1)
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_effects, 2);
    assert_eq!(script.state.borrow().effect_runs, 4);
    assert_eq!(script.state.borrow().effect_cleanups, 2);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_cleanups, 4);
}

#[test]
fn effect_dispose_is_idempotent_and_cancels_initial_and_later_work() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local cancelled=engine.create_effect(function() cancelled_effect_ran() end)
        cancelled() cancelled()
        local dispose=engine.create_effect(function()
            local current=value()
            engine.on_cleanup(function() end)
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_value(1)
            dispose() dispose()
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().effect_cleanups, 1);
}

#[test]
fn effects_start_after_mount_hooks_and_observe_only_the_final_values() {
    let mut script = GameScript::new(source(
        r#"
        local Body=engine.component(function()
            local value,set_value=engine.create_signal(0)
            engine.create_effect(function()
                if value()~=2 then effect_ran_before_mount_stabilized() end
            end)
            engine.on_mount(function() set_value(1) set_value(2) end)
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}}})
        end)
        local a,gap,b=engine.batch(function()
            engine.batch(function() engine.mount(Body()) end)
            return 1,nil,3
        end)
        if a~=1 or gap~=nil or b~=3 then batch_lost_return_values() end
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
}

#[test]
fn untrack_cannot_bypass_pure_or_effect_mutation_guards() {
    for action in [
        "set_value(1)",
        "engine.create_signal(1)",
        "engine.create_block({model=model,occupied_cells={{x=0,y=0,z=0}}})",
    ] {
        let body = format!(
            r#"
            local value,set_value=engine.create_signal(0)
            engine.create_effect(function() engine.untrack(function() {action} end) end)
        "#
        );
        let mut script = GameScript::new(source(&body)).unwrap();
        assert!(
            script.spawn().unwrap_err().contains("반응성 조회"),
            "{action}"
        );
        assert_eq!(script.state.borrow().evaluating, 0);
        assert_eq!(script.state.borrow().effect_depth, 0);
        script.shutdown().now_or_never().unwrap().unwrap();
    }
}

#[test]
fn failed_effect_cleanup_runs_remaining_cleanups_and_restores_context() {
    let mut script = GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        local cleaned=false
        engine.create_effect(function()
            local current=value()
            engine.on_cleanup(function() cleaned=true end)
            engine.on_cleanup(function() engine.untrack(false) end)
        end)
        engine.on_cleanup(function()
            if not cleaned then remaining_cleanup_was_skipped() end
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_value(1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("untrack 본문은 함수")
    );
    assert_eq!(script.state.borrow().effect_cleanups, 2);
    assert_eq!(script.state.borrow().evaluating, 0);
    assert_eq!(script.state.borrow().effect_depth, 0);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);
}

#[test]
fn untrack_restores_tracking_after_an_error_caught_at_the_host_boundary() {
    let mut script = GameScript::new(source(
        r#"
        local tick,set_tick=engine.create_signal(0)
        local noise,set_noise=engine.create_signal(0)
        engine.create_effect(function()
            local ok=attempt(function()
                engine.untrack(function()
                    local ignored=noise()
                    engine.batch(function() engine.untrack(false) end)
                end)
            end)
            if ok then expected_failure_was_lost() end
            local tracked=tick()
            engine.on_cleanup(function() end)
        end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_noise(1) else set_tick(1) end
        end}))
    "#,
    ))
    .unwrap();
    let attempt = script
        .lua
        .create_function(|_, run: Function| Ok(run.call::<()>(()).is_ok()))
        .unwrap();
    script.lua.globals().set("attempt", attempt).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 2);
    assert_eq!(script.state.borrow().evaluating, 0);
    assert_eq!(script.state.borrow().effect_depth, 0);
}

#[test]
fn effects_can_dispose_themselves_without_tracking_further_reads() {
    let mut script = GameScript::new(source(r#"
        local tick,set_tick=engine.create_signal(0)
        local dispose
        dispose=engine.create_effect(function()
            local before=tick()
            engine.on_cleanup(function() end)
            dispose()
            local after=tick()
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_tick(1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn effect_lifetime_operations_cannot_be_hidden_inside_a_pure_binding() {
    for operation in [
        "engine.create_effect(function() end)",
        "engine.on_cleanup(function() end)",
        "dispose()",
    ] {
        let mut script = GameScript::new(source(&format!(
            r#"
            local dispose=engine.create_effect(function() end)
            return engine.mount(engine.block(model,{{occupied_cells={{{{x=0,y=0,z=0}}}},
                cell=function()
                    engine.untrack(function() {operation} end)
                    return {{x=0,y=0,z=0}}
                end}}))
        "#
        )))
        .unwrap();
        assert!(
            script.spawn().unwrap_err().contains("순수 계산"),
            "{operation}"
        );
        script.shutdown().now_or_never().unwrap().unwrap();
    }
}

#[test]
fn disposing_effects_releases_the_live_quota_and_unused_callbacks() {
    let mut script = GameScript::new(source(
        r#"
        for index=1,300 do
            local dispose=engine.create_effect(function() cancelled_effect_ran() end)
            dispose()
        end
        for index=1,128 do engine.create_effect(function() end) end
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().component_effects, 128);
    assert_eq!(script.state.borrow().effect_runs, 128);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_effects, 0);

    let mut exceeded = GameScript::new(source(
        "for index=1,129 do engine.create_effect(function() end) end",
    ))
    .unwrap();
    assert!(exceeded.spawn().unwrap_err().contains("effect 한도"));
}
