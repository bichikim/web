use super::*;

#[test]
fn ordinary_when_recreation_keeps_working_without_manual_gc() {
    let mut script=GameScript::new(source(r#"
        local show,set_show=engine.create_signal(true)
        local Child=engine.component(function()
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_show(not show()) end},engine.when(show,Child())))
    "#)).unwrap();
    script.spawn().unwrap();
    for turn in 0..1024 {
        click(&mut script, "block-1").unwrap_or_else(|error| panic!("turn={turn}: {error}"));
        assert_eq!(
            script.state.borrow().instances.len(),
            if turn % 2 == 0 { 1 } else { 2 }
        );
    }
}

#[test]
fn on_mount_still_runs_once_for_each_keyed_list_render_owner() {
    let mut script=GameScript::new(source(r#"
        local mounts=0
        engine.on_cleanup(function() if mounts~=2 then list_mount_registration_was_rejected() end end)
        return engine.mount(engine.for_each({1,2},function(item) return item end,function(item)
            engine.on_mount(function() mounts+=1 end)
            return engine.block(model,{cell={x=item()*2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end))
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 2);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn on_mount_rejects_registration_from_events_instead_of_silently_dropping_it() {
    let mut script = GameScript::new(source(
        r#"
        local Body=engine.component(function()
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
                engine.on_mount(function() end)
            end})
        end)
        return engine.mount(Body())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("on_mount")
    );
}

#[test]
fn on_mount_rejects_registration_inside_a_placement_hook() {
    let mut script = GameScript::new(source(
        r#"
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_spawn=function()
            engine.on_mount(function() end)
        end}))
    "#,
    ))
    .unwrap();
    assert!(script.spawn().unwrap_err().contains("on_mount"));
}

#[test]
fn repeated_placement_owned_mounts_keep_live_resources_within_quotas() {
    let mut script=GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        local Child=engine.component(function()
            local value=engine.create_signal(1)
            local memo=engine.create_memo(function() return value() end)
            engine.create_effect(function() local current=memo() end)
            return engine.block(model,{cell={x=4,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(not placed()) end},
            engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},on_spawn=function() engine.mount(Child()) end})))
    "#)).unwrap();
    script.spawn().unwrap();
    let mut retained = Vec::new();
    for epoch in 0..3 {
        for turn in 0..128 {
            click(&mut script, "block-1").unwrap();
            let state = script.state.borrow();
            let active = usize::from(turn % 2 == 1);
            assert_eq!(state.instances.len(), 2 + active);
            assert_eq!(state.component_effects, active);
            assert_eq!(state.component_memos, active);
            assert_eq!(state.active_handlers, 1 + active);
            assert!(state.retiring.is_empty());
        }
        // Two complete cycles also collect userdata released by the preceding cycle.
        script.lua.gc_collect().unwrap();
        script.lua.gc_collect().unwrap();
        retained.push(script.lua.used_memory());
        eprintln!("owner retention epoch={epoch} bytes={}", retained[epoch]);
    }
    assert!(retained.iter().all(|bytes| *bytes < MAX_MEMORY_BYTES));
}

#[test]
fn placement_cleanup_removes_nested_mounts_without_waiting_for_another_input() {
    let mut script=GameScript::new(source(r#"
        local placed,set_placed=engine.create_signal(true)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_placed(false) end},
            engine.block(model,{cell={x=2,y=0,z=0},placed=placed,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function()
                    engine.mount(engine.block(model,{cell={x=4,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end}))
                end})))
    "#)).unwrap();
    assert_eq!(script.spawn().unwrap().len(), 3);
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, vec!["block-2", "block-3"]);
    assert_eq!(script.state.borrow().instances.len(), 2);
    assert!(!script.has_click_handler("block-3"));
    assert!(script.state.borrow().retiring.is_empty());
}

#[test]
fn unmount_during_a_mount_hook_cancels_remaining_hooks_in_that_subtree() {
    let mut script = GameScript::new(source(
        r#"
        local dispose
        local Body=engine.component(function()
            engine.on_mount(function() dispose() end)
            engine.on_mount(function() cancelled_hook_ran() end)
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        local requested=false
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            if not requested then requested=true dispose=engine.mount(Body()) end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert_eq!(script.state.borrow().instances.len(), 1);
}

#[test]
fn unmount_during_child_spawn_cancels_pending_parent_spawn_hooks() {
    let mut script=GameScript::new(source(r#"
        local dispose
        local Body=engine.component(function()
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function() cancelled_parent_spawn_ran() end},
                engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_spawn=function() dispose() end}))
        end)
        local requested=false
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            if not requested then requested=true dispose=engine.mount(Body()) end
        end}))
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert_eq!(script.state.borrow().instances.len(), 1);
}
