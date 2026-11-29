use super::*;

#[test]
fn many_readers_share_one_calculation_and_equal_results_skip_effect_cleanup() {
    let mut script = GameScript::new(source(
        r#"
        local Body=engine.component(function()
            local value,set_value=engine.create_signal(0)
            local memo=engine.create_memo(function() return value()//2 end)
            engine.create_effect(function()
                local first,second=memo(),memo()
                if first~=second then inconsistent_memo_read() end
                engine.on_cleanup(function() end)
            end)
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=memo()/4,g=0,b=0} end,
                on_click=function()
                    set_value(value()+1)
                    for index=1,5 do local cached=memo() end
                end})
        end)
        return engine.mount(Body())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().memo_runs, 1);
    assert_eq!(script.state.borrow().memo_reads, 3);
    for (calculations, effects, colors) in [(2, 1, 0), (3, 2, 1), (4, 2, 0)] {
        assert_eq!(click(&mut script, "block-1").unwrap().colors.len(), colors);
        assert_eq!(script.state.borrow().memo_runs, calculations);
        assert_eq!(script.state.borrow().effect_runs, effects);
        assert_eq!(script.state.borrow().effect_cleanups, effects - 1);
        assert_eq!(script.state.borrow().component_runs, 1);
    }
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_memos, 0);
    assert_eq!(script.state.borrow().effect_cleanups, 2);
}

#[test]
fn equal_upstream_memos_skip_downstream_calculations() {
    let mut script=GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        local lower=engine.create_memo(function() return value()//2 end)
        local upper=engine.create_memo(function() return lower()*2 end)
        engine.create_effect(function() local result=upper() end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_value(value()+1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().memo_runs, 2);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, 3);
    assert_eq!(script.state.borrow().effect_runs, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, 5);
    assert_eq!(script.state.borrow().effect_runs, 2);
}

#[test]
fn diamond_dependencies_and_mid_batch_reads_observe_consistent_final_values() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local left=engine.create_memo(function() return value()*2 end)
        local right=engine.create_memo(function() return value()*3 end)
        local sum=engine.create_memo(function() return left()+right() end)
        engine.create_effect(function()
            if sum()~=value()*5 or left()~=value()*2 then intermediate_value_was_observed() end
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            engine.batch(function()
                set_value(1)
                if sum()~=5 then stale_mid_batch_read() end
                set_value(2)
            end)
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, 9);
    assert_eq!(script.state.borrow().effect_runs, 2);
}

#[test]
fn branch_changes_replace_dependencies_even_when_the_result_is_equal() {
    let mut script = GameScript::new(source(
        r#"
        local branch,set_branch=engine.create_signal(true)
        local a,set_a=engine.create_signal(0)
        local b,set_b=engine.create_signal(0)
        local memo=engine.create_memo(function() return if branch() then a() else b() end)
        engine.create_effect(function() local current=memo() end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_branch(false)
            elseif step==2 then set_a(1)
            else set_b(1) end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    for (memos, effects) in [(2, 1), (2, 1), (3, 2)] {
        click(&mut script, "block-1").unwrap();
        assert_eq!(script.state.borrow().memo_runs, memos);
        assert_eq!(script.state.borrow().effect_runs, effects);
    }
}

#[test]
fn unobserved_memos_wait_until_read_and_untrack_preserves_their_own_dependencies() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local trigger,set_trigger=engine.create_signal(0)
        local memo=engine.create_memo(function() return value() end)
        engine.create_effect(function()
            local ignored=engine.untrack(memo)
            local tracked=trigger()
        end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_value(1) else set_trigger(1) end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, 1);
    assert_eq!(script.state.borrow().effect_runs, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, 2);
    assert_eq!(script.state.borrow().effect_runs, 2);
}

#[test]
fn memo_results_are_snapshots_and_table_equality_uses_result_identity() {
    let mut script=GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        local stable={x=1}
        local memo=engine.create_memo(function()
            local current=value()
            return if current<2 then stable else {x=1}
        end)
        stable.x=99
        engine.create_effect(function()
            if memo().x~=1 or memo()~=memo() then memo_snapshot_was_mutated() end
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_value(value()+1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().effect_runs, 2);

    let mut readonly = GameScript::new(source(
        "local memo=engine.create_memo(function() return {x=1} end) memo().x=2",
    ))
    .unwrap();
    assert!(readonly.spawn().is_err());
}

#[test]
fn memo_children_keep_declarations_and_disposed_memos_reject_late_reads() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local escaped
        local Child=engine.component(function()
            escaped=engine.create_memo(function() return value() end)
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=escaped(),g=0,b=0} end})
        end)
        local nodes,set_nodes=engine.create_signal({Child()})
        local children=engine.create_memo(function() return nodes() end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_nodes({})
            elseif step==2 then set_value(1)
            else local expired=escaped() end
        end},children))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().component_memos, 2);
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert_eq!(script.state.borrow().component_memos, 1);
    let runs = script.state.borrow().memo_runs;
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().memo_runs, runs);
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("종료된 memo")
    );
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_memos, 0);
}

#[test]
fn cycles_and_pure_computation_failures_restore_engine_context() {
    let mut cycle=GameScript::new(source(r#"
        local cyclic,set_cyclic=engine.create_signal(false)
        local a,b
        a=engine.create_memo(function() return if cyclic() then b() else 0 end)
        b=engine.create_memo(function() return a()+1 end)
        engine.create_effect(function() local current=a() end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_cyclic(true) end}))
    "#)).unwrap();
    cycle.spawn().unwrap();
    assert!(click(&mut cycle, "block-1").unwrap_err().contains("순환"));
    assert_eq!(cycle.state.borrow().evaluating, 0);
    cycle.shutdown().now_or_never().unwrap().unwrap();
    for action in [
        "set_value(1)",
        "engine.create_memo(function() return 1 end)",
        "engine.create_effect(function() end)",
        "engine.on_cleanup(function() end)",
    ] {
        let mut script=GameScript::new(source(&format!(r#"
            local value,set_value=engine.create_signal(0)
            engine.create_memo(function() engine.untrack(function() {action} end) return value() end)
        "#))).unwrap();
        assert!(script.spawn().is_err(), "{action}");
        assert_eq!(script.state.borrow().evaluating, 0);
        assert_eq!(script.state.borrow().effect_depth, 0);
        script.shutdown().now_or_never().unwrap().unwrap();
    }
}

#[test]
fn memo_results_and_live_and_dependency_depth_limits_are_validated() {
    for body in [
        "engine.create_memo(false)",
        "engine.create_memo(function() return 0/0 end)",
        "engine.create_memo(function() return function() end end)",
        "for index=1,129 do engine.create_memo(function() return 1 end) end",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
    }
    for (depth, allowed) in [(32, true), (33, false)] {
        let mut script=GameScript::new(source(&format!(r#"
            local value,set_value=engine.create_signal(0)
            local current=value
            for index=1,{depth} do
                local previous=current
                current=engine.create_memo(function() return previous()+1 end)
            end
            engine.create_effect(function() local result=current() end)
            return engine.mount(engine.block(model,{{occupied_cells={{{{x=0,y=0,z=0}}}},on_click=function() set_value(1) end}}))
        "#))).unwrap();
        script.spawn().unwrap();
        let result = click(&mut script, "block-1");
        if allowed {
            assert!(result.is_ok(), "{result:?}");
        } else {
            assert!(result.unwrap_err().contains("깊이"));
        }
        script.shutdown().now_or_never().unwrap().unwrap();
    }
}
