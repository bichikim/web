use super::*;

#[test]
fn moving_a_multicell_block_leaves_static_chunks_indexed_at_constant_luau_cost() {
    let run = |chunk_count: usize| {
        let mut script = GameScript::new(source(
            &r#"
            local function cell(x, y, z) return {x=x, y=y, z=z} end
            local footprint = {}
            for z = 0, 3 do
                for x = 0, 3 do footprint[#footprint + 1] = cell(x, 0, z) end
            end
            local chunks = {}
            for index = 1, CHUNK_COUNT do
                chunks[index] = engine.Block({cell=cell(4*(index-1),-1,0), occupied_cells=footprint})
            end
            local anchor, set_anchor = engine.create_signal(cell(2,0,0))
            local actor = engine.Block({cell=anchor, occupied_cells={cell(0,0,0), cell(1,0,0)},
                on_click=function() set_anchor(cell(3,0,0)) end})
            return engine.mount({actor, chunks})
            "#.replace("CHUNK_COUNT", &chunk_count.to_string()),
        ))
        .unwrap();
        script.start_layout().unwrap();
        let chunk_cells = |state: &HostState| {
            state
                .occupied
                .iter()
                .filter(|((_, cell), _)| cell.y == -1)
                .map(|(key, owner)| (*key, owner.clone()))
                .collect::<BTreeMap<_, _>>()
        };
        let before = chunk_cells(&script.state.borrow());
        let changes = click(&mut script, "block-1").unwrap();
        assert_eq!(changes.moves.len(), 1);
        assert!(changes.spawns.is_empty() && changes.despawns.is_empty());
        let state = script.state.borrow();
        assert_eq!(before.len(), 16 * chunk_count);
        assert_eq!(chunk_cells(&state), before);
        let owner = |x| {
            state
                .occupied
                .get(&(SceneId::DEFAULT, GridCell { x, y: 0, z: 0 }))
                .map(String::as_str)
        };
        assert_eq!(owner(2), None);
        assert_eq!(owner(3), Some("block-1"));
        assert_eq!(owner(4), Some("block-1"));
        script.interrupts.get()
    };
    assert_eq!(run(2), run(70));
}

#[test]
fn preview_status_cannot_change_a_signal_or_stop_the_scene() {
    let mut script = GameScript::new(source(
        r#"
        local x,set_x=engine.create_signal(0)
        local unmount=engine.mount(engine.Block({
            model=model,occupied_cells={{x=0,y=0,z=0}},
            cell=function() return {x=x(),y=0,z=0} end,
            on_click=function() set_x(x()+1) end,
        }))
        return unmount,function() set_x(99) return "invalid" end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.spawn().unwrap();
    assert_eq!(
        script.example_preview(),
        "Luau 미리보기 상태를 읽지 못했습니다."
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap().moves[0].world_cell.x,
        1
    );
}

#[test]
fn preview_unsaved_query_reads_current_state_without_using_the_frame_budget() {
    let mut script = GameScript::new(source(
        r#"
        local x,set_x=engine.create_signal(0)
        local unmount=engine.mount(engine.Block({
            model=model,occupied_cells={{x=0,y=0,z=0}},
            cell=function() return {x=x(),y=0,z=0} end,
            on_click=function() set_x(x()+1) end,
        }))
        return unmount,nil,nil,function()
            if x() == 2 then set_x(99) end
            if x() == 3 then while true do end end
            return x() ~= 0
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.spawn().unwrap();
    assert!(!script.preview_has_unsaved_changes().unwrap());
    click(&mut script, "block-1").unwrap();
    let interrupts = script.interrupts.get();
    let limit = script.interrupt_limit.get();
    assert!(script.preview_has_unsaved_changes().unwrap());
    assert_eq!(script.interrupts.get(), interrupts);
    assert_eq!(script.interrupt_limit.get(), limit);

    click(&mut script, "block-1").unwrap();
    assert!(script.preview_has_unsaved_changes().is_err());
    assert_eq!(
        click(&mut script, "block-1").unwrap().moves[0].world_cell.x,
        3
    );
    let interrupts = script.interrupts.get();
    assert!(script.preview_has_unsaved_changes().is_err());
    assert_eq!(script.interrupts.get(), interrupts);
    assert_eq!(script.interrupt_limit.get(), limit);
    assert_eq!(
        click(&mut script, "block-1").unwrap().moves[0].world_cell.x,
        4
    );
}

#[test]
fn dev_example_records_two_ordered_inputs_and_one_final_memo_effect_update() {
    let mut script =
        GameScript::new(include_str!("../../../../assets/frames.luau").into()).unwrap();
    script.enable_frame_metrics();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 1.).unwrap();
    dispatch(&mut script, "block-1", 2.).unwrap();
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.colors[0].color, [0.3, 0.85, 0.55]);
    assert_eq!(
        script.frame_preview(),
        "순서 1 → 2 · 입력 2 · 누적 입력 2 · flush 1 · memo +1 · effect +1"
    );
    assert_eq!(script.state.borrow().memo_runs, 2);
    assert_eq!(script.state.borrow().effect_runs, 2);
    assert_eq!(script.state.borrow().component_runs, 1);
}

pub(super) fn dispatch(script: &mut GameScript, target: &str, x: f32) -> Result<(), String> {
    let mut local = |_: &str, point| Ok(point);
    let mut raycast = || Ok(Vec::new());
    script.dispatch_click(
        ClickInput {
            target: target.into(),
            button: bevy::picking::pointer::PointerButton::Primary,
            screen_position: Vec2::new(x, 0.),
            hit: None,
        },
        ClickQueries {
            local_position: &mut local,
            raycast_all: &mut raycast,
        },
    )
}

#[test]
fn ordered_clicks_accumulate_state_before_one_final_memo_and_effect_update() {
    let mut script = GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        local trace=""
        local total=engine.create_memo(function() return value()*2 end)
        engine.create_effect(function()
            local current=total()
            if current~=0 and (current~=4 or trace~="12") then intermediate_effect_ran() end
            engine.on_cleanup(function() end)
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function(event)
            trace..=event.screen_position.x
            set_value(value()+1)
        end},engine.block(model,{occupied_cells={{x=0,y=0,z=0}},
            cell=function() return {x=2+total(),y=0,z=0} end,
            color=function() return {r=total()/10,g=0,b=0} end})))
    "#)).unwrap();
    script.spawn().unwrap();
    assert!(!script.has_pending_frame());
    dispatch(&mut script, "block-1", 1.).unwrap();
    dispatch(&mut script, "block-1", 2.).unwrap();
    assert!(script.has_pending_frame());
    assert_eq!(script.state.borrow().memo_runs, 1);
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().placements["block-2"].world_cell.x, 2);
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.moves.len(), 1);
    assert_eq!(changes.moves[0].world_cell.x, 6);
    assert_eq!(changes.colors[0].color, [0.4, 0., 0.]);
    assert_eq!(script.state.borrow().memo_runs, 2);
    assert_eq!(script.state.borrow().effect_runs, 2);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
    assert!(!script.has_pending_frame());
    assert_eq!(script.flush_frame().unwrap(), WorldChanges::default());
    assert_eq!(script.state.borrow().memo_runs, 2);
    assert_eq!(script.state.borrow().effect_runs, 2);
}

#[test]
fn final_equal_memo_result_skips_effect_cleanup_despite_intermediate_changes() {
    let mut script = GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        local parity=engine.create_memo(function() return value()%2 end)
        engine.create_effect(function()
            if parity()~=0 then intermediate_value_observed() end
            engine.on_cleanup(function() end)
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_value(value()+1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert_eq!(script.flush_frame().unwrap(), WorldChanges::default());
    assert_eq!(script.state.borrow().memo_runs, 2);
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().effect_cleanups, 0);
}

#[test]
fn final_when_and_placed_values_preserve_owners_and_placement_lifetimes() {
    let mut script = GameScript::new(source(r#"
        local active,set_active=engine.create_signal(true)
        local setups,cleanups=0,0
        local Child=engine.component(function()
            return engine.block(model,{cell={x=2,y=0,z=0},placed=active,occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function() setups+=1 engine.on_cleanup(function() cleanups+=1 end) end})
        end)
        engine.on_cleanup(function() if setups~=1 or cleanups~=1 then placement_lifetime_repeated() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_active(not active()) end},
            engine.when(active,Child())))
    "#)).unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert_eq!(script.flush_frame().unwrap(), WorldChanges::default());
    assert_eq!(script.state.borrow().component_runs, 1);
    assert_eq!(script.state.borrow().spawn_runs, 1);
    assert_eq!(script.state.borrow().spawn_cleanups, 0);
    assert!(script.state.borrow().instances.contains_key("block-2"));
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn mounts_created_in_an_event_wait_for_final_frame_state() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local Body=engine.component(function()
            if value()~=2 then pending_mount_ran_early() end
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_value(value()+1)
            if value()==1 then engine.mount(Body()) end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert_eq!(script.state.borrow().component_runs, 0);
    assert_eq!(script.state.borrow().instances.len(), 1);
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert_eq!(script.flush_frame().unwrap().spawns.len(), 1);
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn event_propagation_and_stop_remain_ordered_before_frame_flush() {
    let mut script = GameScript::new(source(r#"
        local value,set_value=engine.create_signal("")
        engine.create_effect(function()
            local trace=value()
            if trace~="" and trace~="C1P1C2" then event_order_is_wrong() end
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function(event)
            set_value(value().."P"..event.screen_position.x)
        end},engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function(event)
            set_value(value().."C"..event.screen_position.x)
            if event.screen_position.x==2 then event.stop_propagation() end
        end})))
    "#)).unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-2", 1.).unwrap();
    dispatch(&mut script, "block-2", 2.).unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    script.flush_frame().unwrap();
    assert_eq!(script.state.borrow().effect_runs, 2);
}

#[test]
fn later_event_failure_discards_earlier_commands_and_pending_effects_in_the_frame() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        engine.create_effect(function() if value()~=0 then failed_frame_effect_ran() end end)
        local block=engine.create_block({model=model,occupied_cells={{x=0,y=0,z=0}}})
        engine.default_scene.spawn(block,{cell={x=0,y=0,z=0}})
        block.subscribe("click",function(event)
            set_value(value()+1)
            block.set_color({r=0.5,g=0,b=0})
            if event.screen_position.x==2 then later_event_failed() end
        end)
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 1.).unwrap();
    assert!(!script.state.borrow().commands.is_empty());
    assert!(dispatch(&mut script, "block-1", 2.).is_err());
    assert!(!script.has_pending_frame());
    assert_eq!(script.flush_frame().unwrap(), WorldChanges::default());
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert!(script.state.borrow().commands.is_empty());
}

#[test]
fn intermediate_cell_collisions_are_checked_only_for_the_final_frame_layout() {
    let mut script=GameScript::new(source(r#"
        local x,set_x=engine.create_signal(2)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},
            on_click=function(event) set_x(event.screen_position.x) end},{
            engine.block(model,{cell=function() return {x=x(),y=0,z=0} end,occupied_cells={{x=0,y=0,z=0}}}),
            engine.block(model,{cell={x=4,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}}),
        }))
    "#)).unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 4.).unwrap();
    dispatch(&mut script, "block-1", 6.).unwrap();
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.moves.len(), 1);
    assert_eq!(changes.moves[0].world_cell.x, 6);
    dispatch(&mut script, "block-1", 8.).unwrap();
    dispatch(&mut script, "block-1", 4.).unwrap();
    assert!(script.flush_frame().unwrap_err().contains("이미 점유된"));
    assert_eq!(script.state.borrow().placements["block-2"].world_cell.x, 6);
    assert!(!script.has_pending_frame());
}

#[test]
fn shutdown_cancels_pending_frame_work_without_executing_queued_effects() {
    let mut script=GameScript::new(source(r#"
        local value,set_value=engine.create_signal(0)
        engine.create_effect(function()
            if value()~=0 then cancelled_frame_effect_ran() end
            engine.on_cleanup(function() end)
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_value(1) end}))
    "#)).unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert!(script.has_pending_frame());
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(!script.has_pending_frame());
    assert_eq!(script.flush_frame().unwrap(), WorldChanges::default());
    assert_eq!(script.state.borrow().effect_runs, 1);
    assert_eq!(script.state.borrow().effect_cleanups, 1);
}

#[test]
fn explicit_memo_reads_in_handlers_return_current_values_without_running_effects() {
    let mut script = GameScript::new(source(
        r#"
        local value,set_value=engine.create_signal(0)
        local calculations=0
        local derived=engine.create_memo(function() calculations+=1 return value()*2 end)
        engine.create_effect(function() local current=derived() end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_value(value()+1)
            if derived()~=value()*2 or calculations~=value()+1 then explicit_read_was_stale() end
        end}))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    dispatch(&mut script, "block-1", 0.).unwrap();
    assert_eq!(script.state.borrow().effect_runs, 1);
    script.flush_frame().unwrap();
    assert_eq!(script.state.borrow().memo_runs, 3);
    assert_eq!(script.state.borrow().effect_runs, 2);
}
