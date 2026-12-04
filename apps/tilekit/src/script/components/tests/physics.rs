use super::*;

#[test]
fn a_fractional_block_remains_queryable_when_physics_can_pass_through_it() {
    let mut script = GameScript::new(source(
        r#"
        local scene=engine.default_scene
        local function at(x,y) return {x=x,y=y or 0,z=0} end
        local footprint={at(0)}
        local collidable,set_collidable=engine.create_signal(true)
        local obstacle=engine.create_grid_physics({cell=at(0),friction=1})
        local mover=engine.create_grid_physics({cell=at(3)})
        local gate,started
        local unmount=engine.mount({
            engine.PhysicsBlock({body=obstacle,occupied_cells=footprint,collidable=collidable,
                on_spawn=function(block) gate=block end,
                on_click=function()
                    if not started then
                        started=obstacle.start({x=1})
                    else
                        set_collidable(not collidable())
                    end
                end,
                }),
            engine.PhysicsBlock({body=mover,occupied_cells=footprint,
                on_click=function() if not mover.start({x=-4}) then did_not_start() end end}),
            engine.Block({cell=at(0,-1),occupied_cells={at(0),at(1),at(2),at(3)}}),
        })
        return unmount,function()
            local hits=scene.blocks_in_box(at(1),at(1))
            local function boolean(value) return if value then "true" else "false" end
            return boolean(scene.can_stand(at(1))).."/"..boolean(gate.collidable).."/"..
                boolean(hits[1] and hits[1].block==gate).."/"..#hits.."/"..mover.pose().x
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    click(&mut script, "block-1").unwrap();
    for _ in 0..4 {
        script.tick_tweens(0.25).unwrap();
        script.flush_frame().unwrap();
    }
    assert_eq!(
        script.state.borrow().placements["block-1"].world_position.x,
        0.5
    );
    assert_eq!(script.example_preview(), "false/true/true/1/3");
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.example_preview(), "true/false/true/1/3");
    click(&mut script, "block-2").unwrap();
    for _ in 0..2 {
        script.tick_tweens(0.25).unwrap();
        script.flush_frame().unwrap();
    }
    assert_eq!(
        script.state.borrow().placements["block-2"].world_position.x,
        1.
    );
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.example_preview(), "false/true/true/1/2");
    script.tick_tweens(0.25).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(
        script.state.borrow().placements["block-2"].world_position.x,
        1.5
    );
}

#[test]
fn friction_stops_a_physics_block_between_cells() {
    let mut script = GameScript::new(source(
        r#"
        local origin = {x=0,y=0,z=0}
        local body = engine.create_grid_physics({cell=origin, friction=1})
        local moves = 0
        local stopped, set_stopped = engine.create_signal(nil)
        local unmount = engine.mount({
            engine.PhysicsBlock({body=body,model=model,occupied_cells={origin},
                on_click=function()
                    if body.phase() == "ready" then body.start({x=1}) else body.reset() end
                end,
                on_move=function(event)
                    if event.pose.x ~= body.pose().x or event.previous_pose.x >= event.pose.x then wrong_pose() end
                    moves += 1
                end,
                on_stop=function(event)
                    if event.target.id ~= "block-1" or event.pose.speed ~= 0 or moves ~= 8 then wrong_stop() end
                    local right = {x=1,y=0,z=0}
                    local scene = engine.default_scene
                    local hits = scene.blocks_in_box(right,right)
                    local across = scene.blocks_in_box(origin,right)
                    if #hits ~= 1 or hits[1].block ~= event.target or hits[1].cell.x ~= 0
                        or hits[1].position.x ~= 0.5 or #across ~= 1 then missing_fractional_hit() end
                    local below = scene.blocks_in_box({x=0,y=-1,z=0},{x=1,y=-1,z=0})
                    if #below ~= 1 or below[1].block == event.target then contact_is_not_overlap() end
                    set_stopped({reason=event.reason, pose=event.pose})
                end}),
            engine.Block({cell={x=0,y=-1,z=0},occupied_cells={origin,{x=1,y=0,z=0}}}),
        })
        return unmount, function()
            local stop = stopped()
            return moves .. "/" .. (if stop then stop.reason .. "/" .. stop.pose.x else "pending")
        end
    "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.example_preview(), "0/pending");
    click(&mut script, "block-1").unwrap();
    for _ in 0..10 {
        script.tick_tweens(0.125).unwrap();
        script.flush_frame().unwrap();
    }
    assert_eq!(
        script.state.borrow().placements["block-1"].position,
        Vec3::new(0.5, 0., 0.)
    );
    assert_eq!(script.example_preview(), "8/rest/0.5");
    assert_eq!(
        click(&mut script, "block-1").unwrap().moves[0].position,
        Vec3::ZERO
    );
    assert_eq!(script.example_preview(), "8/rest/0.5");
}

#[test]
fn physics_uses_every_cell_of_the_block_for_support_and_wall_contact() {
    let mut script = GameScript::new(source(
        r#"
        local origin = {x=0,y=2,z=0}
        local single = {{x=0,y=0,z=0}}
        local body = engine.create_grid_physics({cell=origin, gravity=8, friction=1})
        local unmount = engine.mount({
            engine.PhysicsBlock({body=body, model=model,
                occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
                on_click=function() body.start({z=-4}) end}),
            engine.Block({cell={x=1,y=-1,z=-2},
                occupied_cells={{x=0,y=0,z=0},{x=0,y=0,z=1},{x=0,y=0,z=2}}}),
            engine.Block({cell={x=1,y=0,z=-3}, occupied_cells=single}),
        })
        return unmount, function() return body.phase() end
    "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.example_preview(), "falling");
    script.tick_tweens(0.25).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(
        script.state.borrow().placements["block-1"].world_position.y,
        1.75
    );
    for _ in 0..24 {
        script.tick_tweens(0.1).unwrap();
        script.flush_frame().unwrap();
    }
    assert_eq!(script.example_preview(), "blocked");
    let state = script.state.borrow();
    let body = &state.placements["block-1"];
    assert_eq!(body.world_cell, GridCell { x: 0, y: 0, z: -2 });
    assert_eq!(
        body.definition.occupied_cells[1],
        GridCell { x: 1, y: 0, z: 0 }
    );
    assert!(!state.physics_pending);
}

#[test]
fn physics_rejects_a_collision_in_the_same_frame_and_commits_the_other_block() {
    let mut script = GameScript::new(source(
        r#"
        local origin = {x=0,y=0,z=0}
        local body = engine.create_grid_physics({cell=origin, gravity=0})
        local wall, set_wall = engine.create_signal({x=3,y=0,z=0})
        local stops = 0
        local unmount = engine.mount({
            engine.PhysicsBlock({body=body,model=model,occupied_cells={origin},
                on_click=function() body.start({x=4}) end,
                on_move=function() cancelled_position_was_reported() end,
                on_stop=function(event)
                    if event.reason ~= "blocked" or event.pose.x ~= 0 then wrong_stop() end
                    stops += 1
                end}),
            engine.Block({cell=wall, occupied_cells={origin},
                on_click=function() set_wall({x=1,y=0,z=0}) end}),
        })
        return unmount, function() return body.phase() .. "/" .. stops end
    "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    click(&mut script, "block-1").unwrap();
    script.tick_tweens(0.125).unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.moves.len(), 1);
    assert_eq!(changes.moves[0].target, "block-2");
    assert_eq!(changes.moves[0].world_cell.x, 1);
    assert_eq!(script.example_preview(), "blocked/1");
    let state = script.state.borrow();
    assert_eq!(state.placements["block-1"].world_cell.x, 0);
    assert!(!state.physics_pending);
}

#[test]
fn removing_placement_cancels_motion_and_respawn_uses_the_last_position() {
    let mut script = GameScript::new(source(
        r#"
        local origin = {x=0,y=0,z=0}
        local body = engine.create_grid_physics({cell=origin, gravity=0})
        local visible, set_visible = engine.create_signal(true)
        local moves = 0
        local unmount = engine.mount({
            engine.PhysicsBlock({body=body, model=model, occupied_cells={origin},
                placed=visible, on_click=function() body.start({x=2}) end,
                on_move=function() moves += 1 end,
                on_stop=function() detached_block_reported_a_stop() end}),
            engine.Block({cell={x=0,y=0,z=1}, occupied_cells={origin},
                on_click=function() set_visible(not visible()) end}),
        })
        return unmount, function() return body.phase() .. "/" .. body.pose().x .. "/" .. moves end
    "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    click(&mut script, "block-1").unwrap();
    script.tick_tweens(0.25).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "sliding/0.5/1");
    click(&mut script, "block-2").unwrap();
    assert!(!script.state.borrow().physics_pending);
    script.tick_tweens(1.).unwrap();
    assert!(!script.has_pending_frame());
    let respawn = click(&mut script, "block-2").unwrap();
    assert_eq!(respawn.spawns[0].world_position.x, 0.5);
    assert_eq!(script.example_preview(), "ready/0.5/1");
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(script.state.borrow().fractional.is_empty());
}

#[test]
fn placement_removal_suppresses_move_and_stop_queued_in_the_same_frame() {
    let mut script = GameScript::new(source(
        r#"
        local origin = {x=0,y=0,z=0}
        local body = engine.create_grid_physics({cell=origin, gravity=0})
        local visible, set_visible = engine.create_signal(true)
        return engine.mount({
            engine.PhysicsBlock({body=body,model=model,occupied_cells={origin},placed=visible,
                on_click=function() body.start({x=8}) end,
                on_move=function() detached_block_reported_movement() end,
                on_stop=function() detached_block_reported_a_stop() end}),
            engine.Block({cell={x=2,y=0,z=0},occupied_cells={origin},
                on_click=function() set_visible(false) end}),
        })
    "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    click(&mut script, "block-1").unwrap();
    script.tick_tweens(0.25).unwrap();
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.despawns, vec!["block-1"]);
    assert!(changes.moves.is_empty());
    assert!(!script.state.borrow().physics_pending);
}

#[test]
fn a_fast_block_stops_at_the_face_of_a_fractional_obstacle() {
    let mut script = GameScript::new(source(
        r#"
        local one = {x=0,y=0,z=0}
        local rock = engine.create_grid_physics({cell=one, gravity=0})
        local wall = engine.create_grid_physics({cell={x=3,y=0,z=0},friction=1})
        return engine.mount({
            engine.PhysicsBlock({body=rock,model=model,occupied_cells={one},
                on_click=function() rock.start({x=40}) end}),
            engine.PhysicsBlock({body=wall,model=model,occupied_cells={one},
                on_click=function() wall.start({x=1}) end}),
            engine.Block({cell={x=3,y=-1,z=0},occupied_cells={one,{x=1,y=0,z=0}}}),
        })
    "#,
    ))
    .unwrap();
    script.start_layout().unwrap();
    click(&mut script, "block-2").unwrap();
    for _ in 0..8 {
        script.tick_tweens(0.125).unwrap();
        script.flush_frame().unwrap();
    }
    assert_eq!(
        script.state.borrow().placements["block-2"].world_position.x,
        3.5
    );
    click(&mut script, "block-1").unwrap();
    script.tick_tweens(0.25).unwrap();
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.moves[0].position.x, 2.5);
    assert!(!script.state.borrow().physics_pending);
}
