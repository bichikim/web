use super::*;

fn action(script: &mut GameScript, value: Action) {
    script.queue_action(value);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
}

#[test]
fn interaction_dispatches_to_the_selected_placed_block_without_a_mover() {
    let mut script = GameScript::new(
        r#"return function()
            local remote = engine.create_scene()
            local visible,set_visible = engine.create_signal(true)
            local selected
            local count = 0
            local unrelated_cell = {x=10,y=0,z=0}
            engine.mount({engine.Block({
                cell={x=9,y=0,z=0}, occupied_cells={{x=0,y=0,z=0}}, placed=visible,
                on_spawn=function(block) selected = block end,
                on_interact=function(event)
                    if event.target ~= selected or event.scene ~= remote
                        or event.cell.x ~= 9 or event.data.used_by ~= "switch" then invalid_event() end
                    count += 1
                end,
            }), engine.Block({cell=unrelated_cell, occupied_cells={{x=0,y=0,z=0}}})}, {scene=remote})
            local delivered
            engine.on_action(function(action)
                if action=="interact" then delivered = engine.interact(selected,{used_by="switch"})
                elseif action=="left" then delivered = engine.interact(nil)
                elseif action=="down" then delivered = engine.interact(remote.block_at(unrelated_cell))
                else set_visible(false) end
            end)
            return nil,function() return count .. "/" .. (if delivered then "yes" else "no") end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
    action(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "1/yes");
    action(&mut script, Action::Left);
    assert_eq!(script.example_preview(), "1/no");
    action(&mut script, Action::Interact);
    action(&mut script, Action::Down);
    assert_eq!(script.example_preview(), "2/no");
    action(&mut script, Action::Cancel);
    action(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "2/no");
}

#[test]
fn interaction_data_is_a_read_only_copy() {
    let mut script = GameScript::new(
        r#"return function()
            local selected, feedback
            engine.mount(engine.Block({
                occupied_cells={{x=0,y=0,z=0}},
                on_spawn=function(block) selected = block end,
                on_interact=function(event) feedback = event.data.position end,
            }))
            engine.on_action(function(action)
                if action == "interact" then
                    local original = {position={x=1}}
                    engine.interact(selected, original)
                    original.position.x = 2
                else
                    feedback.x = 3
                end
            end)
            return nil,function() return "" .. (if feedback then feedback.x else 0) end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    action(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "1");
    script.queue_action(Action::Cancel);
    assert!(
        script
            .dispatch_next_action()
            .unwrap_err()
            .contains("readonly")
    );
}

#[test]
fn motion_and_region_events_distinguish_moves_from_transfers() {
    let mut script = GameScript::new(
        r#"return function()
            local function cell(x) return {x=x,y=0,z=0} end
            local floor = {cell(0),cell(1),cell(2)}
            local trace = ""
            local mover = engine.create_grid_mover({cell=cell(0), step_seconds=1,
                on_move_start=function(event) trace ..= "start" .. event.to_cell.x .. " " end,
                on_move_end=function(event) trace ..= "end" .. event.to_cell.x .. " " end,
                on_move_blocked=function(event) trace ..= event.reason .. " " end,
                on_transfer=function(event) trace ..= "transfer" .. event.to_cell.x .. " " end,
            })
            engine.on_action(function(action)
                if action == "interact" then mover.transfer(engine.default_scene,cell(0))
                else mover.move(action) end
            end)
            local unmount = engine.mount({
                engine.Block({cell={x=0,y=-1,z=0},occupied_cells=floor}),
                engine.GridBody({mover=mover}),
                engine.CellZone({cells={cell(1),cell(2)},
                    on_enter=function(event) trace ..= "enter " end,
                    on_exit=function(event) trace ..= "exit:" .. event.cause .. " " end,
                    on_arrive=function(event) trace ..= "arrive " end,
                }),
            })
            return unmount,function() return trace end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.example_preview(), "");
    action(&mut script, Action::Left);
    assert_eq!(script.example_preview(), "space ");
    action(&mut script, Action::Right);
    assert_eq!(script.example_preview(), "space start1 ");
    script.tick_tweens(1.).unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "space start1 end1 enter arrive ");
    action(&mut script, Action::Right);
    script.tick_tweens(1.).unwrap();
    script.flush_frame().unwrap();
    action(&mut script, Action::Interact);
    assert_eq!(
        script.example_preview(),
        "space start1 end1 enter arrive start2 end2 arrive transfer0 exit:transfer "
    );
}

#[test]
fn scene_and_screen_report_stable_transitions_in_order() {
    let mut script = GameScript::new(
        r#"return function()
            local first,second=engine.default_scene,engine.create_scene()
            local open,set_open=engine.create_signal(false)
            local trace=""
            engine.mount(engine.SceneEvents({
                on_enter=function(event)
                    if event.to_scene~=first then wrong_scene() end
                    trace ..= "first+ "
                end,
                on_exit=function(event)
                    if event.from_scene~=first or event.to_scene~=second then wrong_scene() end
                    trace ..= "first- "
                end,
            }))
            engine.mount(engine.SceneEvents({
                on_enter=function(event) trace ..= "second+ " end,
                on_exit=function(event) trace ..= "second- " end,
            }),{scene=second})
            engine.mount(engine.Screen({
                open=open,title="Event screen",
                on_open=function(event) trace ..= "open " end,
                on_close=function(event) trace ..= "close " end,
                on_cancel=function() set_open(false) first.activate() end,
            }))
            engine.on_action(function(action)
                second.activate()
                set_open(true)
                if action=="left" then first.activate() set_open(false) end
            end)
            return nil,function() return trace end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.example_preview(), "first+ ");
    action(&mut script, Action::Left);
    assert_eq!(script.example_preview(), "first+ ");
    action(&mut script, Action::Right);
    assert_eq!(script.example_preview(), "first+ first- second+ open ");
    action(&mut script, Action::Cancel);
    assert_eq!(
        script.example_preview(),
        "first+ first- second+ open second- first+ close "
    );
}
