use super::*;

fn act(script: &mut GameScript, action: Action) -> WorldChanges {
    script.queue_action(action);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap()
}

#[test]
fn forwarded_props_are_lazy_and_keep_live_values_and_callbacks() {
    let mut script = GameScript::new(source(
        r#"
        local first,set_first=engine.create_signal(1)
        local second,set_second=engine.create_signal(5)
        local use_second,select=engine.create_signal(false)
        local reads,calls=0,""
        local function click_first() calls ..= "first" end
        local function click_second() calls ..= "second" end
        local Leaf=engine.component(function(props)
            if props.label~="leaf" or props.enabled~=false then invalid_spread_override() end
            return engine.Block(engine.merge_props(props.block,{
                cell=engine.prop(function()
                    reads+=1
                    return {x=props.x,y=0,z=0}
                end),
                on_click=engine.prop(function() return props.on_click end),
            }))
        end)
        local Wrapper=engine.component(function(props)
            return Leaf(engine.merge_props(props,{label="leaf",enabled=false}))
        end)
        engine.on_action(function(action)
            if action=="interact" then select(true)
            elseif action=="left" then set_first(2)
            else set_second(7) end
        end)
        local unmount=engine.mount(Wrapper({
            label="wrapper",enabled=true,block={model=model,occupied_cells={{x=0,y=0,z=0}}},
            x=engine.prop(function() return if use_second() then second() else first() end),
            unused=engine.prop(function() unread_prop_was_evaluated() end),
            on_click=engine.prop(function() return if use_second() then click_second else click_first end),
        }))
        return unmount,function() return reads .. "/" .. calls end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    let initial = script.start_layout().unwrap();
    let id = &initial.spawns[0].id;
    assert_eq!(initial.spawns[0].world_cell.x, 1);
    click(&mut script, id).unwrap();
    assert_eq!(script.example_preview(), "1/first");
    let switched = act(&mut script, Action::Interact);
    assert_eq!(switched.moves[0].target, *id);
    assert_eq!(switched.moves[0].world_cell.x, 5);
    assert!(switched.spawns.is_empty() && switched.despawns.is_empty());
    assert!(act(&mut script, Action::Left).moves.is_empty());
    click(&mut script, id).unwrap();
    assert_eq!(script.example_preview(), "2/firstsecond");
    assert_eq!(act(&mut script, Action::Right).moves[0].world_cell.x, 7);
    assert_eq!(script.state.borrow().component_runs, 2);
    assert_eq!(script.state.borrow().active_handlers, 1);
}

#[test]
fn props_and_resolved_data_are_read_only_and_getters_cannot_write_signals() {
    for (statement, expected) in [
        ("props.value = 2", "readonly"),
        ("props.value.x = 2", "readonly"),
        ("local value=props.impure", "반응성 조회 중 엔진 변경"),
    ] {
        let mut script = GameScript::new(format!(
            r#"return function()
                local _,set=engine.create_signal(0)
                local Child=engine.component(function(props) {statement} end)
                return engine.mount(Child({{
                    value=engine.prop(function() return {{x=1}} end),
                    impure=engine.prop(function() set(1) return 1 end),
                }}))
            end"#
        ))
        .unwrap();
        let result = script.start_layout().unwrap_err();
        assert!(result.contains(expected), "{result}");
    }
}

#[test]
fn merged_props_iterate_current_values_and_preserve_false_overrides() {
    let mut script = GameScript::new(
        r#"return function()
        local enabled,set_enabled=engine.create_signal(true)
        local read_preview
        local Child=engine.component(function(props)
            read_preview=function()
                for key,value in props do
                    if key=="visible" then return if value then "visible" else "hidden" end
                end
                return "missing"
            end
        end)
        engine.on_action(function() set_enabled(false) end)
        local unmount=engine.mount(Child(engine.merge_props({visible=true},{
            visible=engine.prop(function() return if enabled() then nil else false end),
        })))
        return unmount,function() return read_preview() end
        end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    assert_eq!(script.example_preview(), "visible");
    act(&mut script, Action::Interact);
    assert_eq!(script.example_preview(), "hidden");
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn body_and_camera_switch_to_the_same_mover_and_keep_their_instances() {
    let mut script = GameScript::new(source(
        r#"
        local function cell(x) return {x=x,y=0,z=0} end
        local first=engine.create_grid_mover({cell=cell(0)})
        local second=engine.create_grid_mover({cell=cell(2),step_seconds=1})
        local selected,select=engine.create_signal(false)
        local function mover() return if selected() then second else first end
        local Follower=engine.component(function(props)
            return {
                engine.GridBody(engine.merge_props(props,{model=model})),
                engine.FollowCamera(props),
            }
        end)
        engine.on_action(function(action)
            if action=="interact" then select(true)
            elseif action=="cancel" then select(false)
            else mover().step(action) end
        end)
        return engine.mount({
            Follower({mover=engine.prop(mover)}),
            engine.Block({cell={x=0,y=-1,z=0},occupied_cells={cell(0),cell(1),cell(2),cell(3)}}),
        })
        "#,
    ))
    .unwrap();
    let initial = script.start_layout().unwrap();
    let body = &initial.spawns[0].id;
    let camera = initial.nodes.iter().next().unwrap();
    assert_eq!(camera.position.x, 0.5);

    let switched = act(&mut script, Action::Interact);
    assert!(switched.spawns.is_empty() && switched.despawns.is_empty());
    assert_eq!(switched.moves[0].target, *body);
    assert_eq!(switched.moves[0].world_cell.x, 2);
    let followed = switched.nodes.iter().next().unwrap();
    assert_eq!(followed.id, camera.id);
    assert_eq!(followed.position.x, 2.5);

    let step = act(&mut script, Action::Right);
    assert_eq!(step.moves[0].world_cell.x, 3);
    script.tick_tweens(0.5).unwrap();
    assert_eq!(
        script
            .flush_frame()
            .unwrap()
            .nodes
            .iter()
            .next()
            .unwrap()
            .position
            .x,
        3.
    );
    let returned = act(&mut script, Action::Cancel);
    assert_eq!(returned.moves[0].world_cell.x, 0);
    assert_eq!(returned.nodes.iter().next().unwrap().position.x, 0.5);
    assert_eq!(script.state.borrow().component_runs, 3);
}

#[test]
fn rejecting_a_mover_switch_does_not_cancel_the_new_movers_step() {
    let mut script = GameScript::new(source(
        r#"
        local function cell(x) return {x=x,y=0,z=0} end
        local first=engine.create_grid_mover({cell=cell(0)})
        local second=engine.create_grid_mover({cell=cell(2),step_seconds=1})
        local selected,select=engine.create_signal(false)
        local obstructed,obstruct=engine.create_signal(false)
        local mover=engine.prop(function() return if selected() then second else first end)
        local collisions=0
        engine.on_action(function(action)
            if action=="interact" then
                if not second.step("right") then expected_second_step() end
                obstruct(true)
            else
                obstruct(false)
            end
            select(true)
        end)
        local unmount=engine.mount({
            engine.GridBody({mover=mover,model=model,on_blocked=function()
                collisions+=1
                select(false)
            end}),
            engine.FollowCamera({mover=mover}),
            engine.Block({cell={x=0,y=-1,z=0},occupied_cells={cell(0),cell(1),cell(2),cell(3)}}),
            engine.Block({cell=cell(3),occupied_cells={cell(0)},placed=obstructed}),
        })
        return unmount,function()
            return collisions .. "/" .. (if second.walking() then "walking" else "idle")
        end
        "#,
    ))
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    let refused = act(&mut script, Action::Interact);
    assert!(refused.moves.is_empty() && matches!(refused.nodes, NodeChanges::Unchanged));
    assert_eq!(refused.spawns[0].world_cell.x, 3);
    assert_eq!(script.example_preview(), "1/walking");
    let accepted = act(&mut script, Action::Cancel);
    assert_eq!(accepted.moves[0].world_cell.x, 3);
    assert_eq!(accepted.nodes.iter().next().unwrap().position.x, 2.5);
    assert_eq!(script.state.borrow().component_runs, 2);
}
