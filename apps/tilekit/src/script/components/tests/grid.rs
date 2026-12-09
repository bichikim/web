use super::*;

#[test]
fn chunk_grid_loads_signed_coordinates_without_retaining_old_chunks() {
    let mut script = GameScript::new(source(
        r#"
        local start={x=1,y=0,z=1}
        local cell,set_cell=engine.create_signal(start)
        local turn=0
        engine.on_action(function(action)
            if action=="interact" then
                turn+=1
                set_cell({x=-turn*80,y=0,z=turn*48})
            elseif action=="right" then set_cell({x=2,y=0,z=1})
            else set_cell(start) end
        end)
        return engine.mount(engine.ChunkGrid({cell=cell,origin=start,margin=4,
            build=function(chunk)
                return engine.Block({model=model,cell={x=chunk.x,y=-1,z=chunk.z},
                    occupied_size={x=chunk.size,y=1,z=chunk.size}})
            end}))
    "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    assert_eq!(script.state.borrow().managed_layout.len(), 4);
    script.queue_action(Action::Right);
    script.dispatch_next_action().unwrap();
    let changes = script.flush_frame().unwrap();
    assert!(changes.spawns.is_empty() && changes.despawns.is_empty());

    for turn in 1..=256 {
        script.queue_action(Action::Interact);
        script.dispatch_next_action().unwrap();
        let changes = script.flush_frame().unwrap();
        assert_eq!(changes.spawns.len(), 4);
        assert_eq!(changes.despawns.len(), 4);
        let state = script.state.borrow();
        assert_eq!(state.instances.len(), 4);
        assert_eq!(state.occupied.len(), 4 * 256);
        assert!(state.occupied.contains_key(&(
            SceneId::DEFAULT,
            GridCell {
                x: -turn * 80,
                y: -1,
                z: turn * 48
            }
        )));
        assert!(state.retiring.is_empty());
    }
    script.queue_action(Action::Left);
    script.dispatch_next_action().unwrap();
    let returned = script.flush_frame().unwrap();
    assert!(
        returned
            .spawns
            .iter()
            .any(|block| block.world_cell == GridCell { x: 1, y: -1, z: 1 })
    );
}

#[test]
fn chunk_grid_protects_nearby_cells_and_finishes_prefetch_without_input() {
    let mut script = GameScript::new(source(
        r#"
        local function at(x,z) return {x=x,y=0,z=z} end
        local cell,set_cell=engine.create_signal(at(3,3))
        engine.on_action(function(action)
            if action=="down" or action=="interact" then
                local work=0
                for index=1,5500 do work+=index end
                assert(work==15127750)
            end
            if action=="right" then set_cell(at(5,5))
            elseif action=="down" then set_cell(at(7,5))
            elseif action=="left" then set_cell(at(3,3)) end
        end)
        return engine.mount(engine.ChunkGrid({cell=cell,size=8,margin=1,
            build=function(chunk)
                return engine.Block({model=model,cell={x=chunk.x,y=-1,z=chunk.z},
                    occupied_size={x=chunk.size,y=1,z=chunk.size}})
            end}))
    "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    let center = script
        .state
        .borrow()
        .instances
        .keys()
        .next()
        .cloned()
        .unwrap();
    let move_anchor = |script: &mut GameScript, action| {
        script.queue_action(action);
        script.dispatch_next_action().unwrap();
        script.flush_frame().unwrap()
    };
    assert!(move_anchor(&mut script, Action::Right).spawns.is_empty());
    assert!(script.state.borrow().chunk_work_pending);
    assert!(move_anchor(&mut script, Action::Interact).spawns.is_empty());
    assert!(script.state.borrow().chunk_work_pending);
    let abandoned = move_anchor(&mut script, Action::Left);
    assert!(abandoned.spawns.is_empty() && abandoned.despawns.is_empty());
    assert!(!script.state.borrow().chunk_work_pending);

    move_anchor(&mut script, Action::Right);
    let required = move_anchor(&mut script, Action::Down);
    assert_eq!(required.spawns.len(), 1);
    assert_eq!(
        required.spawns[0].world_cell,
        GridCell { x: 8, y: -1, z: 0 }
    );
    assert!(
        script
            .state
            .borrow()
            .occupied
            .contains_key(&(SceneId::DEFAULT, GridCell { x: 8, y: -1, z: 5 }))
    );

    for _ in 0..8 {
        script.tick_tweens(1. / 60.).unwrap();
        let changes = script.flush_frame().unwrap();
        assert!(changes.spawns.len() <= 2);
    }
    let state = script.state.borrow();
    assert_eq!(state.instances.len(), 4);
    assert!(state.instances.contains_key(&center));
    assert!(!state.chunk_work_pending);
}

#[test]
fn unmounting_a_chunk_grid_cancels_its_pending_job() {
    let mut script = GameScript::new(source(
        r#"
        local cell,set_cell=engine.create_signal({x=3,y=0,z=3})
        local visible,set_visible=engine.create_signal(true)
        engine.on_action(function(action)
            if action=="right" then set_cell({x=5,y=0,z=5}) else set_visible(false) end
        end)
        return engine.mount(engine.when(visible,engine.ChunkGrid({cell=cell,size=8,margin=1,
            build=function(chunk)
                return engine.Block({model=model,cell={x=chunk.x,y=-1,z=chunk.z},
                    occupied_size={x=1,y=1,z=1}})
            end})))
    "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    script.queue_action(Action::Right);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert!(script.state.borrow().chunk_work_pending);

    script.queue_action(Action::Left);
    script.dispatch_next_action().unwrap();
    let changes = script.flush_frame().unwrap();
    assert!(changes.spawns.is_empty());
    assert_eq!(changes.despawns.len(), 1);
    assert!(!script.state.borrow().chunk_work_pending);
    assert!(script.state.borrow().instances.is_empty());
    script.tick_tweens(1. / 60.).unwrap();
    assert!(!script.state.borrow().frame_pending);
}

#[test]
fn reaching_the_grid_coordinate_limit_blocks_instead_of_stopping_the_vm() {
    let mut script = GameScript::new(source(r#"
        local edge={x=1000000,y=0,z=0}
        local notified=false
        local mover=engine.create_grid_mover({cell=edge,heading="right",on_move_blocked=function(event)
            notified=event.reason=="space" and event.to_cell==nil
        end})
        engine.on_action(function()
            local moved, reason=mover.move("right")
            if moved or reason~="blocked" or mover.facing_cell()~=nil or mover.interact() then
                error("invalid step at world edge")
            end
        end)
        return nil, function() return if notified then "edge blocked" else "not notified" end
    "#)).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Right);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert!(script.is_running());
    assert_eq!(script.example_preview(), "edge blocked");
}

#[test]
fn a_gate_push_updates_the_grid_mover_and_follow_camera_before_the_next_input() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local function at(x,y) return {x=x,y=y or 0,z=0} end
        local footprint={at(0)}
        local gate=engine.create_block({model=model,occupied_cells=footprint,collidable=false})
        scene.spawn(gate,{cell=at(1)})
        local steps,pushes=0,0
        local mover=engine.create_grid_mover({cell=at(1),on_step=function() steps+=1 end})
        local unmount=engine.mount({
            engine.Block({cell=at(0,-1),occupied_cells={at(0),at(1),at(2)}}),
            engine.GridBody({mover=mover,on_push=function(event)
                if mover.cell().x~=0 or mover.pose().x~=0 or event.delta.x~=-1 then stale_mover() end
                pushes+=1
            end}),
            engine.FollowCamera({mover=mover}),
        })
        engine.on_action(function(action)
            if action=="interact" then
                if not gate.set_collidable(true) then did_not_close() end
            elseif action=="cancel" then
                gate.set_collidable(false)
            elseif action=="right" then
                if mover.move(action)==gate.collidable then wrong_collision() end
            end
        end)
        return unmount, function()
            return mover.cell().x.."/"..mover.pose().x.."/"..steps.."/"..pushes
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    let dispatch = |script: &mut GameScript, action| {
        script.queue_action(action);
        script.dispatch_next_action().unwrap();
        script.flush_frame().unwrap()
    };
    let pushed = dispatch(&mut script, Action::Interact);
    assert_eq!(pushed.moves.len(), 1);
    assert_eq!(pushed.moves[0].world_cell.x, 0);
    assert_eq!(pushed.nodes.iter().next().unwrap().position.x, 0.5);
    assert_eq!(script.example_preview(), "0/0/0/1");
    dispatch(&mut script, Action::Right);
    assert_eq!(script.example_preview(), "0/0/0/1");
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Right);
    script.tick_tweens(0.2).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "1/1/1/1");
}

#[test]
fn a_held_key_chains_linear_steps_in_one_frame_and_release_finishes_the_current_step() {
    let mut script = GameScript::new(r#"return function()
        local origin = {x=0,y=0,z=0}
        local floor = {origin, {x=1,y=0,z=0}, {x=2,y=0,z=0}, {x=3,y=0,z=0}}
        local steps = 0
        local mover = engine.create_grid_mover({cell=origin, step_seconds=1, on_step=function() steps += 1 end})
        engine.on_action(function(action) mover.step(action) end)
        local unmount = engine.mount({
            engine.Block({cell={x=0,y=-1,z=0}, occupied_cells=floor}),
            engine.GridBody({mover=mover}),
        })
        return unmount, function()
            return mover.pose().x .. "/" .. mover.cell().x .. "/" .. steps
                .. (if mover.walking() then "/walk" else "/idle")
        end
    end"#.into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    let frame = |script: &mut GameScript, seconds| {
        script.tick_tweens(seconds).unwrap();
        script.dispatch_next_action().unwrap();
        script.flush_frame().unwrap();
    };
    script.set_movement_key(KeyCode::ArrowRight, true);
    frame(&mut script, 0.);
    frame(&mut script, 0.25);
    assert_eq!(script.example_preview(), "0.25/1/0/walk");
    frame(&mut script, 0.8);
    assert_eq!(script.example_preview(), "1.05/2/1/walk");
    script.set_movement_key(KeyCode::ArrowRight, false);
    frame(&mut script, 0.2);
    assert_eq!(script.example_preview(), "1.25/2/1/walk");
    frame(&mut script, 0.85);
    assert_eq!(script.example_preview(), "2/2/2/idle");
    script.set_movement_key(KeyCode::ArrowRight, true);
    frame(&mut script, 0.);
    assert_eq!(script.example_preview(), "2/3/2/walk");
}

#[test]
fn step_zones_wait_for_arrival_and_only_react_to_walks_in_their_scene() {
    let mut script = GameScript::new(
        r#"return function()
            local first, second = engine.default_scene, engine.create_scene()
            local left, right = {x=0,y=0,z=0}, {x=1,y=0,z=0}
            local floor = {cell={x=0,y=-1,z=0}, occupied_cells={left,right}}
            local trace = ""
            local mover = engine.create_grid_mover({cell=left, step_seconds=0.2})
            engine.mount({
                engine.Block(floor), engine.GridBody({mover=mover}),
                engine.StepZone({cells={left,right,right}, on_step=function(event)
                    if event.scene ~= first or event.from_cell.x ~= 0 or event.to_cell.x ~= 1 then invalid_event() end
                    if event.mover.transfer(second, {x=8,y=0,z=0}) then accepted_invalid_exit() end
                    if not event.mover.transfer(second, left) then rejected_exit() end
                    trace ..= "portal"
                end}),
                engine.StepZone({cells={right}, on_step=function() ran_after_transfer() end}),
            }, {scene=first})
            engine.mount({engine.Block(floor), engine.GridBody({mover=mover}),
                engine.StepZone({cells=function() return {left} end, on_step=function() arrival_is_not_a_step() end}),
            }, {scene=second})
            engine.on_action(function(action) mover.step(action) end)
            return nil, function() return trace end
        end"#.into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Left);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "");

    script.queue_action(Action::Right);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    script.tick_tweens(0.1).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
    assert_eq!(script.example_preview(), "");

    script.tick_tweens(0.1).unwrap();
    let changes = script.flush_frame().unwrap();
    assert_ne!(script.scene_snapshot().active, SceneId::DEFAULT);
    assert_eq!(changes.active_scene, Some(script.scene_snapshot().active));
    assert_eq!(changes.spawns[0].world_cell, GridCell { x: 0, y: 0, z: 0 });
    assert_eq!(script.example_preview(), "portal");
}

#[test]
fn a_collision_in_the_candidate_layout_cancels_the_pending_step() {
    let mut script = GameScript::new(
        r#"return function()
            local left, right = {x=0,y=0,z=0}, {x=1,y=0,z=0}
            local blocked, block = engine.create_signal(false)
            local reason = ""
            local mover = engine.create_grid_mover({cell=left,
                on_step=function() phantom_step() end,
                on_move_start=function() phantom_move_start() end,
                on_move_blocked=function(event)
                    if not event.blocker or event.to_cell.x ~= 1 then invalid_block_event() end
                    reason = event.reason
                end,
            })
            local unmount = engine.mount({
                engine.Block({cell={x=0,y=-1,z=0}, occupied_cells={left,right}}),
                engine.GridBody({mover=mover}),
                engine.Block({cell=right, occupied_cells={left}, placed=blocked}),
                engine.StepZone({cells={right}, on_step=function() phantom_zone_event() end}),
            })
            engine.on_action(function(action)
                mover.step(action)
                block(true)
            end)
            return unmount, function()
                return if mover.walking() then "walking" else "idle at " .. mover.cell().x .. "/" .. reason
            end
        end"#.into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Right);
    script.dispatch_next_action().unwrap();
    let changes = script.flush_frame().unwrap();
    assert!(changes.moves.is_empty());
    assert_eq!(changes.spawns[0].world_cell.x, 1);
    script.tick_tweens(1.).unwrap();
    assert!(!script.has_pending_frame());
    assert_eq!(script.example_preview(), "idle at 0/layout");
}

#[test]
fn interaction_targets_the_facing_occupant_and_ends_with_its_scope() {
    let mut script = GameScript::new(r#"return function()
        local a, b, c = {x=0,y=0,z=0}, {x=1,y=0,z=0}, {x=2,y=0,z=0}
        local present, set_present = engine.create_signal(true)
        local mover = engine.create_grid_mover({cell=a, heading="right", step_seconds=0.2})
        local used = 0
        engine.on_action(function(action)
            if action == "interact" then mover.interact()
            elseif action == "cancel" then set_present(false)
            else mover.step(action) end
        end)
        local unmount = engine.mount({
            engine.Block({cell={x=0,y=-1,z=0}, occupied_cells={a,b,c}}), engine.GridBody({mover=mover}),
            engine.when(present, engine.Block({cell=c, occupied_cells={a,b}, on_interact=function(event)
                if event.scene ~= mover.scene() or event.cell.x ~= 2
                    or event.target ~= mover.scene().block_at({x=3,y=0,z=0}) then bad_target() end
                used += 1
            end})),
        })
        return unmount, function() return "used " .. used end
    end"#.into()).unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    let dispatch = |script: &mut GameScript, action| {
        script.queue_action(action);
        script.dispatch_next_action().unwrap();
        script.flush_frame().unwrap();
    };
    dispatch(&mut script, Action::Interact);
    dispatch(&mut script, Action::Right);
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "used 0");
    script.tick_tweens(0.2).unwrap();
    script.flush_frame().unwrap();
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "used 1");
    dispatch(&mut script, Action::Cancel);
    dispatch(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "used 1");
}
