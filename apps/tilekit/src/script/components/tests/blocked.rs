use super::*;

#[test]
fn a_reactive_gate_pushes_a_block_without_remounting_it() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local function at(x,y) return {x=x,y=y or 0,z=0} end
        local footprint={at(0)}
        local closed,set_closed=engine.create_signal(true)
        local visitor_x,set_visitor_x=engine.create_signal(0)
        local gate,visitor
        local interactions,pushes,mounts=0,0,0
        local Gate=engine.component(function(props)
            return engine.Block(engine.merge_props({model=model,cell=at(1),occupied_cells=footprint,
                on_spawn=function(block) gate=block; mounts+=1 end,
                on_interact=function() interactions+=1 end,
                on_click=function()
                    if not engine.interact(gate) then lost_interaction() end
                    set_closed(not closed())
                end,
            },props))
        end)
        local unmount=engine.mount({
            Gate({collidable=engine.prop(closed)}),
            engine.Block({cell=function() return at(visitor_x()) end,occupied_cells=footprint,
                on_spawn=function(block) visitor=block end,
                on_click=function()
                    set_visitor_x(if visitor_x()==0 then 1 else 0)
                end,
                on_push=function(event)
                    if event.target~=visitor or not gate.collidable or event.delta.x~=-1 then bad_push() end
                    pushes+=1
                end,
                on_blocked=function() set_visitor_x(0) end}),
            engine.Block({cell=at(0,-1),occupied_cells={at(0),at(1)}}),
        })
        return unmount,function()
            local function boolean(value) return if value then "true" else "false" end
            return boolean(gate.collidable).."/"..boolean(scene.can_stand(at(1))).."/"..
                boolean(scene.block_at(at(1))==gate).."/"..#scene.blocks_in_box(at(1),at(1))..
                "/"..interactions.."/"..pushes.."/"..mounts
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.example_preview(), "true/false/true/1/0/0/1");
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(script.example_preview(), "false/true/true/1/1/0/1");
    assert_eq!(
        click(&mut script, "block-2").unwrap().moves[0].world_cell.x,
        1
    );
    assert_eq!(script.example_preview(), "false/false/false/2/1/0/1");
    let close = click(&mut script, "block-1").unwrap();
    assert_eq!(close.moves.len(), 1);
    assert_eq!(close.moves[0].world_cell.x, 0);
    assert!(close.spawns.is_empty() && close.despawns.is_empty());
    assert_eq!(script.example_preview(), "true/false/true/1/2/1/1");
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(script.example_preview(), "false/true/true/1/3/1/1");
    assert_eq!(script.state.borrow().placements["block-2"].world_cell.x, 0);
    assert_eq!(
        click(&mut script, "block-2").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap().moves[0].world_cell.x,
        1
    );
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn a_gate_stays_open_when_a_push_would_move_a_block_off_its_support() {
    let mut script = GameScript::new(source(
        r#"
        local origin={x=0,y=0,z=0}
        local closed,set_closed=engine.create_signal(false)
        local blocked=false
        local unmount=engine.mount({
            engine.Block({model=model,occupied_cells={origin},collidable=closed,
                on_click=function() set_closed(true) end,
                on_blocked=function(event)
                    if event.hit_cell.x~=0 or not event.blocker.collidable then invalid_blocker() end
                    blocked=true
                    set_closed(false)
                end}),
            engine.Block({occupied_cells={origin}}),
            engine.Block({cell={x=0,y=-1,z=0},occupied_cells={origin}}),
        })
        return unmount,function()
            return if blocked and not closed() then "open" else "pending"
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(script.example_preview(), "open");
    assert_eq!(
        script.state.borrow().placements["block-2"].world_position,
        bevy::math::DVec3::ZERO
    );
}

fn blocked_source(handler: &str) -> String {
    source(&format!(
        r#"
        local cell, set_cell = engine.create_signal(0)
        local function at(x) return {{x=x,y=0,z=0}} end
        local footprint = {{at(0)}}
        return engine.mount({{
            engine.Block({{model=model, occupied_cells=footprint, cell=function() return at(cell()) end,
                on_click=function() set_cell(1) end, on_blocked={handler}}}),
            engine.Block({{model=model, occupied_cells=footprint, cell=at(1)}}),
            engine.Block({{model=model, occupied_cells=footprint, cell=at(2)}}),
        }})
        "#
    ))
}

#[test]
fn a_blocked_move_bubbles_to_its_owner_and_restores_the_next_inputs_origin() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x,y,z) return {x=x,y=y,z=z} end
        local footprint = {at(0,0,0)}
        local Root = engine.component(function()
            local x,set_x=engine.create_signal(0)
            local shade,set_shade=engine.create_signal(0)
            local mirror=engine.create_memo(function() return -x() end)
            local previous,direction,trace,player,owner,wall=0,1,""
            engine.create_effect(function()
                if x()==2 or mirror()==-2 then rejected_position_reached_effect() end
            end)
            local Player=engine.component(function()
                return engine.Block({model=model,occupied_cells=footprint,
                    cell=function() return at(x(),1,0) end,
                    on_click=function(event)
                        player=event.target
                        previous=x()
                        set_x(previous+direction)
                        set_shade(shade()+1)
                    end,
                    on_blocked=function(event)
                        if event.phase~="before_commit" or event.target~=player or
                            event.current_target~=player or event.blocker~=wall or
                            event.from_cell.x~=1 or event.from_cell.y~=0 or
                            event.to_cell.x~=2 or event.hit_cell.x~=2 or x()~=2
                        then wrong_collision_payload() end
                        trace..="B"
                    end,
                })
            end)
            return {
                engine.Block({model=model,cell=at(0,-1,0),occupied_cells=footprint,
                    color=function() return {r=shade()/10,g=0,b=0} end,
                    on_spawn=function(block) owner=block end,
                    on_blocked=function(event)
                        if trace~="B" or event.current_target~=owner or event.target~=player then wrong_order() end
                        trace=""
                        direction=-1
                        set_x(previous)
                    end,
                    children=engine.Group({children=Player()}),
                }),
                engine.Block({model=model,occupied_cells=footprint,
                    cell=function() return at(mirror(),0,2) end}),
                engine.Block({model=model,occupied_cells=footprint,cell=at(2,0,0),
                    on_spawn=function(block) wall=block end}),
            }
        end)
        return engine.mount(Root())
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let accepted = click(&mut script, "block-2").unwrap();
    assert_eq!(accepted.moves.len(), 2);
    assert_eq!(accepted.moves[0].world_cell.x, 1);
    assert_eq!(accepted.moves[1].world_cell.x, -1);

    let rejected = click(&mut script, "block-2").unwrap();
    assert!(rejected.moves.is_empty());
    assert!(rejected.spawns.is_empty() && rejected.despawns.is_empty());
    assert_eq!(rejected.colors.len(), 1);
    assert_eq!(rejected.colors[0].color, [0.2, 0., 0.]);
    assert_eq!(script.state.borrow().component_runs, 2);

    let reversed = click(&mut script, "block-2").unwrap();
    assert_eq!(reversed.moves.len(), 2);
    assert!(reversed.moves.iter().all(|block| block.world_cell.x == 0));
    assert_eq!(script.state.borrow().component_runs, 2);
}

#[test]
fn multiple_blocked_moves_can_be_corrected_in_successive_rounds_of_one_frame() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x,z) return {x=x,y=0,z=z} end
        local footprint={at(0,0)}
        local first,set_first=engine.create_signal(0)
        local second,set_second=engine.create_signal(0)
        local trace=""
        engine.create_effect(function()
            if first()==1 or second()==1 then observed_invalid_candidate() end
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(first(),0) end,
                on_click=function(event) trace..=event.screen_position.x set_first(1) end,
                on_blocked=function() if trace~="12" then wrong_input_order() end trace..="B" set_first(0) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1,0)}),
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(second(),2) end,
                on_click=function(event) trace..=event.screen_position.x set_second(1) end,
                on_blocked=function() if trace~="12B" then wrong_collision_order() end set_second(2) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1,2)}),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    frames::dispatch(&mut script, "block-1", 1.).unwrap();
    frames::dispatch(&mut script, "block-3", 2.).unwrap();
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.moves.len(), 1);
    assert_eq!(changes.moves[0].target, "block-3");
    assert_eq!(changes.moves[0].world_cell.x, 2);
    assert!(!script.has_pending_frame());
}

#[test]
fn the_second_mover_can_recover_a_conflict_with_another_moving_block() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local shared,set_shared=engine.create_signal(0)
        local first
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(shared()) end,
                on_click=function() set_shared(1) end, on_spawn=function(block) first=block end}),
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(2-shared()) end,
                on_blocked=function(event)
                    if event.blocker~=first or event.from_cell.x~=2 or event.to_cell.x~=1 then wrong_mover() end
                    set_shared(0)
                end}),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
}

#[test]
fn multi_cell_collision_can_stop_bubbling_and_preserve_placement_lifetimes() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x,y,z) return {x=x,y=y,z=z} end
        local x,set_x=engine.create_signal(0)
        local active,set_active=engine.create_signal(true)
        local cleanups=0
        return engine.mount({
            engine.Block({model=model,occupied_cells={at(0,0,0)},cell=at(2,0,0)}),
            engine.Block({model=model,occupied_cells={at(0,0,0)},cell=at(0,-1,0),
                on_blocked=function() stopped_parent_ran() end,
                children={
                    engine.Block({model=model,occupied_cells={at(0,0,0),at(1,0,0)},
                        cell=function() return at(x(),1,0) end,
                        on_click=function() set_x(1) set_active(false) end,
                        on_blocked=function(event)
                            if event.to_cell.x~=1 or event.hit_cell.x~=2 or cleanups~=0
                            then wrong_footprint_or_cleanup() end
                            event.stop_propagation()
                            set_x(0)
                            set_active(true)
                        end}),
                    engine.Block({model=model,occupied_cells={at(0,0,0)},cell=at(0,1,3),placed=active,
                        on_spawn=function() return function() cleanups+=1 end end}),
                }}),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-3").unwrap(),
        WorldChanges::default()
    );
    assert_eq!(script.state.borrow().spawn_runs, 1);
    assert_eq!(script.state.borrow().spawn_cleanups, 0);
}

#[test]
fn recovery_can_remove_an_imperative_blocker_without_writing_a_signal() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local scene=engine.default_scene
        local wall=engine.create_block({model=model,occupied_cells=footprint})
        scene.spawn(wall,{cell=at(1)})
        return engine.mount(engine.Block({model=model,occupied_cells=footprint,
            cell=function() return at(x()) end,
            on_click=function() set_x(1) end,
            on_blocked=function(event) scene.despawn(event.blocker) end}))
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.despawns, ["block-1"]);
    assert_eq!(changes.moves[0].world_cell.x, 1);
}

#[test]
fn an_unchanged_collision_stops_before_calling_the_handler_again() {
    let mut script = GameScript::new(blocked_source(
        "function(event) event.target.set_color({r=1,g=0,b=0}) end",
    ))
    .unwrap();
    script.spawn().unwrap();
    let error = click(&mut script, "block-1").unwrap_err();
    assert!(error.contains("on_blocked 이후에도 같은 충돌"), "{error}");
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    assert!(script.state.borrow().commands.is_empty());
}

#[test]
fn alternate_blocked_destinations_stop_at_the_reactive_round_limit() {
    let mut script = GameScript::new(blocked_source(
        "function(event) set_cell(3-event.to_cell.x) end",
    ))
    .unwrap();
    script.spawn().unwrap();
    frames::dispatch(&mut script, "block-1", 0.).unwrap();
    // The expired-deadline test covers the time limit separately.
    script
        .recovery_deadline
        .set(Some(Instant::now() + Duration::from_secs(60)));
    let error = script.flush_frame().unwrap_err();
    assert!(error.contains("반응성 갱신 한도"), "{error}");
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    assert!(!script.has_pending_frame());
    assert!(script.recovery_deadline.get().is_none());
}

#[test]
fn an_expired_recovery_deadline_discards_the_pending_frame() {
    let mut script = GameScript::new(blocked_source("function() set_cell(0) end")).unwrap();
    script.spawn().unwrap();
    frames::dispatch(&mut script, "block-1", 0.).unwrap();
    script.recovery_deadline.set(Some(Instant::now()));
    let error = script.flush_frame().unwrap_err();
    assert!(error.contains("이동 충돌 복구 시간 한도"), "{error}");
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    assert!(script.state.borrow().commands.is_empty());
    assert!(!script.has_pending_frame());
    assert!(script.recovery_deadline.get().is_none());
}

#[test]
fn a_blocked_handler_with_an_infinite_loop_cannot_stall_the_tick() {
    let mut script = GameScript::new(blocked_source("function() while true do end end")).unwrap();
    script.spawn().unwrap();
    let error = click(&mut script, "block-1").unwrap_err();
    assert!(
        error.contains("실행 예산") || error.contains("이동 충돌 복구 시간 한도"),
        "{error}"
    );
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    assert!(script.state.borrow().commands.is_empty());
}

#[test]
fn collision_events_and_coordinate_records_are_readonly() {
    for write in ["event.phase='after_commit'", "event.to_cell.x=9"] {
        let mut script =
            GameScript::new(blocked_source(&format!("function(event) {write} end"))).unwrap();
        script.spawn().unwrap();
        let error = click(&mut script, "block-1").unwrap_err();
        assert!(error.contains("readonly"), "{error}");
        assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    }
}

#[test]
fn an_escaped_stop_callback_cannot_change_later_events() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local saved
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function()
                    if saved then saved() else set_x(1) end
                end,
                on_blocked=function(event) saved=event.stop_propagation set_x(0) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    let error = click(&mut script, "block-1").unwrap_err();
    assert!(
        error.contains("현재 처리 중인 충돌 이벤트가 아닙니다"),
        "{error}"
    );
}

#[test]
fn pure_memos_cannot_stop_blocked_event_propagation() {
    let mut script = GameScript::new(blocked_source(
        "function(event) local value=engine.create_memo(event.stop_propagation) value() end",
    ))
    .unwrap();
    script.spawn().unwrap();
    let error = click(&mut script, "block-1").unwrap_err();
    assert!(error.contains("반응성 조회 중 엔진 변경"), "{error}");
    assert!(script.state.borrow().commands.is_empty());
}

#[test]
fn collision_recovery_rejects_an_invalid_handler_during_initialization() {
    let mut script = GameScript::new(blocked_source("true")).unwrap();
    let error = script.spawn().unwrap_err();
    assert!(error.contains("on_blocked는 함수"), "{error}");
}

#[test]
fn collision_preserves_a_temporarily_hidden_child_and_commits_an_independent_replacement() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local replace,set_replace=engine.create_signal(false)
        local mounted,cleaned={},{}
        local Block=engine.component(function(props)
            engine.on_mount(function()
                mounted[props.id]=(mounted[props.id] or 0)+1
                engine.on_cleanup(function() cleaned[props.id]=(cleaned[props.id] or 0)+1 end)
            end)
            return engine.Block({model=model,occupied_cells=footprint,cell=at(props.cell),
                on_spawn=function() end})
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function()
                    if replace() then
                        if mounted.kept~=1 or cleaned.kept or mounted.old~=1 or cleaned.old~=1
                            or mounted.new~=1 or cleaned.new then wrong_lifecycle_counts() end
                        set_x(-1)
                    else
                        set_x(1)
                        set_replace(true)
                    end
                end,
                on_blocked=function()
                    if cleaned.kept or cleaned.old or mounted.new then candidate_escaped() end
                    set_x(0)
                end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
            engine.when(function() return x()==0 or x()==-1 end,Block({id="kept",cell=3})),
            engine.when(function() return not replace() end,Block({id="old",cell=4})),
            engine.when(replace,Block({id="new",cell=4})),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.moves.is_empty());
    assert_eq!(changes.despawns, ["block-4"]);
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.spawns[0].world_cell.x, 4);
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 0);
    assert!(script.state.borrow().placements.contains_key("block-3"));
    assert!(!script.state.borrow().instances.contains_key("block-4"));
    assert_eq!(script.state.borrow().component_runs, 3);
    assert_eq!(script.state.borrow().spawn_runs, 3);
    assert_eq!(script.state.borrow().spawn_cleanups, 1);
    assert!(script.state.borrow().commands.is_empty());
    let next = click(&mut script, "block-1").unwrap();
    assert_eq!(next.moves[0].world_cell.x, -1);
    assert_eq!(script.state.borrow().component_runs, 3);
}

#[test]
fn a_restored_list_key_keeps_its_state_and_an_independent_key_mounts_once() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local expanded,set_expanded=engine.create_signal(false)
        local bodies,mounts,cleanups={},{},{}
        local function rows()
            if not expanded() then return {"kept"} end
            return {if x()==1 then "candidate" else "kept","new"}
        end
        local list=engine.for_each(rows,function(key) return key end,function(value)
            local id=value()
            bodies[id]=(bodies[id] or 0)+1
            engine.on_cleanup(function() cleanups[id]=(cleanups[id] or 0)+1 end)
            engine.on_mount(function() mounts[id]=(mounts[id] or 0)+1 end)
            local color,set_color=engine.create_signal(0.2)
            return engine.Block({model=model,occupied_cells=footprint,
                cell=at(if id=="kept" then 3 elseif id=="new" then 4 else 5),
                color=function() return {r=color(),g=0,b=0} end,
                on_click=function() set_color(color()+0.2) end})
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function()
                    if expanded() then
                        if bodies.kept~=1 or mounts.kept~=1 or cleanups.kept or
                            bodies.new~=1 or mounts.new~=1 or cleanups.new or
                            bodies.candidate~=1 or mounts.candidate or cleanups.candidate~=1
                        then incorrect_list_lifecycle() end
                    else
                        set_x(1)
                        set_expanded(true)
                    end
                end,
                on_blocked=function() set_x(0) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
            list,
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-3").unwrap().colors[0].color[0],
        0.4
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.despawns.is_empty() && changes.moves.is_empty());
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.spawns[0].world_cell.x, 4);
    assert_eq!(script.state.borrow().list_entries, 2);
    assert_eq!(script.state.borrow().instances.len(), 4);
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
    let change = click(&mut script, "block-3").unwrap();
    assert!((change.colors[0].color[0] - 0.6).abs() < 1e-6);
}

#[test]
fn independent_mount_and_unmount_requests_settle_with_a_blocked_move() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local old_cleanup,new_mount=0,0
        local Old=engine.component(function()
            engine.on_cleanup(function() old_cleanup+=1 end)
            return engine.Block({model=model,occupied_cells=footprint,cell=at(3)})
        end)
        local New=engine.component(function()
            engine.on_mount(function() new_mount+=1 end)
            return engine.Block({model=model,occupied_cells=footprint,cell=at(3)})
        end)
        local unmount=engine.mount(Old())
        local installed=false
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function()
                    if installed then
                        if old_cleanup~=1 or new_mount~=1 then repeated_hook() end
                    else
                        installed=true
                        set_x(1)
                        unmount()
                        engine.mount(New())
                    end
                end,
                on_blocked=function() set_x(0) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.despawns, ["block-1"]);
    assert_eq!(changes.spawns.len(), 1);
    assert!(changes.moves.is_empty());
    assert_eq!(
        click(&mut script, "block-2").unwrap(),
        WorldChanges::default()
    );
}

#[test]
fn a_blocked_tick_can_replace_scene_nodes_at_the_full_layout_limit() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local x,set_x=engine.create_signal(0)
        local start=1
        local ids,set_ids=engine.create_signal({1,2,3,4,5,6,7,8,9,10,11,12,13,14})
        local mounts,cleanups=0,0
        local lights=engine.for_each(ids,function(id) return id end,function(id)
            engine.on_mount(function()
                mounts+=1
                engine.on_cleanup(function() cleanups+=1 end)
            end)
            return engine.PointLight({position=function() return {x=id(),y=4,z=0} end})
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function()
                    if mounts~=start+13 or cleanups~=start-1 then repeated_light_hook() end
                    start+=14
                    local next={}
                    for i=1,14 do next[i]=start+i-1 end
                    set_ids(next)
                    set_x(1)
                end,
                on_blocked=function() set_x(0) end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
            lights,
        })
        "#,
    ))
    .unwrap();
    assert_eq!(script.start_layout().unwrap().nodes.iter().count(), 14);
    for first_x in [15., 29., 43.] {
        let changes = click(&mut script, "block-1").unwrap();
        assert!(changes.moves.is_empty());
        let NodeChanges::Replace(nodes) = changes.nodes else {
            panic!("expected a replacement for the new list")
        };
        assert_eq!(nodes.len(), 14);
        assert_eq!(nodes[0].position.x, first_x);
        assert_eq!(script.state.borrow().list_entries, 14);
    }
}

#[test]
fn a_block_released_in_the_same_tick_no_longer_blocks_the_move() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local shown,set_shown=engine.create_signal(true)
        local x,set_x=engine.create_signal(0)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function() set_x(1) set_shown(false) end,
                on_blocked=function() old_occupancy_was_used() end}),
            engine.when(shown,engine.Block({model=model,occupied_cells=footprint,cell=at(1)})),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, ["block-2"]);
    assert_eq!(changes.moves[0].world_cell.x, 1);
}

#[test]
fn an_unresolved_collision_keeps_the_old_scope_until_shutdown() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x) return {x=x,y=0,z=0} end
        local footprint={at(0)}
        local shown,set_shown=engine.create_signal(true)
        local x,set_x=engine.create_signal(0)
        local old_cleanups,new_mounts=0,0
        local Old=engine.component(function()
            engine.on_cleanup(function() old_cleanups+=1 end)
            return engine.Block({model=model,occupied_cells=footprint,cell=at(3)})
        end)
        local New=engine.component(function()
            engine.on_mount(function() new_mounts+=1 end)
            return engine.Block({model=model,occupied_cells=footprint,cell=at(3)})
        end)
        engine.on_cleanup(function()
            if old_cleanups~=1 or new_mounts~=0 then invalid_shutdown_lifecycle() end
        end)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,cell=function() return at(x()) end,
                on_click=function() set_x(1) set_shown(false) end,
                on_blocked=function()
                    if old_cleanups~=0 or new_mounts~=0 then published_a_rejected_tree() end
                end}),
            engine.Block({model=model,occupied_cells=footprint,cell=at(1)}),
            engine.when(shown,Old()),
            engine.when(function() return not shown() end,New()),
        })
        "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let error = click(&mut script, "block-1").unwrap_err();
    assert!(error.contains("on_blocked 이후에도 같은 충돌"), "{error}");
    assert!(script.state.borrow().placements.contains_key("block-3"));
    assert!(!script.state.borrow().placements.contains_key("block-4"));
    assert!(script.state.borrow().commands.is_empty());
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn preparing_a_candidate_does_not_raise_the_limit_of_committed_signals() {
    let mut script = GameScript::new(source(
        r#"
        local TooMany=engine.component(function()
            for index=1,129 do engine.create_signal(index) end
            engine.on_mount(function() exceeded_quota_was_mounted() end)
            return engine.Block({model=model,occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(TooMany())
        "#,
    ))
    .unwrap();
    let error = script.start_layout().unwrap_err();
    assert!(error.contains("signal 한도를 초과했습니다."), "{error}");
    assert!(script.state.borrow().commands.is_empty());
}
