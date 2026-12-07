#[path = "tests/physics.rs"]
mod physics;
#[path = "tests/rendering.rs"]
mod rendering;
use super::*;

#[test]
fn removing_a_component_cancels_its_active_tween() {
    let mut script = GameScript::new(
        r#"return function()
        local visible, set_visible = engine.create_signal(true)
        local model = engine.create_box_model({size={x=1,y=1,z=1},color={r=1,g=0,b=0}})
        local Part = engine.component(function()
            local progress, play = engine.create_tween(0)
            engine.on_mount(function() play(1, 2) end)
            return engine.Mesh({model=model, offset=function() return {x=progress()} end})
        end)
        return engine.mount(engine.Block({
            model=model, occupied_cells={{x=0,y=0,z=0}},
            on_click=function() set_visible(false) end,
            children=engine.when(visible, Part()),
        }))
    end"#
            .into(),
    )
    .unwrap();
    script.start_layout().unwrap();
    script.tick_tweens(0.5).unwrap();
    assert!(
        script
            .flush_frame()
            .unwrap()
            .nodes
            .iter()
            .next()
            .unwrap()
            .position
            .x
            > 0.
    );
    let changes = script
        .click(
            ClickInput {
                target: "block-1".into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::ZERO,
                hit: None,
            },
            ClickQueries {
                local_position: &mut |_, point| Ok(point),
                raycast_all: &mut || Ok(Vec::new()),
            },
        )
        .unwrap();
    assert!(matches!(changes.nodes, NodeChanges::Replace(nodes) if nodes.is_empty()));
    script.tick_tweens(0.5).unwrap();
    assert!(!script.has_pending_frame());
}

#[path = "tests/effects.rs"]
mod effects;

#[path = "tests/memos.rs"]
mod memos;

#[path = "tests/lists.rs"]
mod lists;

#[path = "tests/presence.rs"]
mod presence;

#[path = "tests/spawning.rs"]
mod spawning;

#[path = "tests/frames.rs"]
mod frames;

#[path = "tests/grid.rs"]
mod grid;

#[path = "tests/events.rs"]
mod component_events;

#[path = "tests/props.rs"]
mod props;

#[path = "tests/screen.rs"]
mod screen;

#[path = "tests/blocked.rs"]
mod blocked;

#[path = "tests/review.rs"]
mod review;

fn source(body: &str) -> String {
    format!(
        r#"return function()
    local model=engine.create_box_model({{size={{x=1,y=1,z=1}},color={{r=0,g=0,b=1}}}})
    {body}
end"#
    )
}

fn click(script: &mut GameScript, id: &str) -> Result<WorldChanges, String> {
    let mut local = |_: &str, point| Ok(point);
    let mut raycast = || Ok(Vec::new());
    script.click(
        ClickInput {
            target: id.into(),
            button: bevy::picking::pointer::PointerButton::Primary,
            screen_position: Vec2::ZERO,
            hit: None,
        },
        ClickQueries {
            local_position: &mut local,
            raycast_all: &mut raycast,
        },
    )
}

#[test]
fn block_components_snapshot_defaults_and_props_and_replace_whole_fields() {
    let mut script = GameScript::new(source(
        r#"
        local default_calls=0
        local cell,set_cell=engine.create_signal({x=0,y=0,z=0})
        local defaults={
            cell=cell,
            occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
            model_offset={x=1,y=2,z=3},model_scale={x=2,y=3,z=4},
            color={r=0,g=0,b=1},
            on_click=function(event)
                default_calls+=1
                set_cell({x=1,y=0,z=0})
            end,
        }
        local Box=engine.block_component(model,defaults)
        defaults.occupied_cells[2].x=99
        defaults.model_offset.x=99
        defaults.color.r=1
        -- An unused declaration must not evaluate its invalid block options.
        Box({unknown=true})
        local first=Box()
        local props={cell={x=5,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
            model_offset={z=9},model_scale={x=5},color={r=0.75,g=0,b=0},
            on_click=function(event)
                if default_calls~=1 then default_handler_was_chained() end
                set_cell({x=3,y=0,z=0})
            end}
        local second=Box(props)
        props.cell.x=100
        props.model_offset.z=99
        props.color.r=0
        return engine.mount({first,second})
    "#,
    ))
    .unwrap();
    assert!(script.state.borrow().instances.is_empty());
    assert_eq!(script.state.borrow().component_runs, 0);
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 2);
    assert_eq!(blocks[0].definition.occupied_cells.len(), 2);
    assert_eq!(blocks[0].definition.occupied_cells[1].x, 1);
    assert_eq!(blocks[0].definition.model_offset, Vec3::new(1., 2., 3.));
    assert_eq!(blocks[0].definition.model_scale, Vec3::new(2., 3., 4.));
    assert_eq!(blocks[0].color, [0., 0., 1.]);
    assert_eq!(blocks[1].position, Vec3::new(5., 0., 0.));
    assert_eq!(blocks[1].definition.occupied_cells.len(), 1);
    assert_eq!(blocks[1].definition.model_offset, Vec3::new(0., 0., 9.));
    assert_eq!(blocks[1].definition.model_scale, Vec3::new(5., 1., 1.));
    assert_eq!(blocks[1].color, [0.75, 0., 0.]);
    assert!(Arc::ptr_eq(
        blocks[0].definition.model.as_ref().unwrap(),
        blocks[1].definition.model.as_ref().unwrap()
    ));
    assert_eq!(
        click(&mut script, "block-1").unwrap().moves[0].position,
        Vec3::new(1., 0., 0.)
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap().moves[0].position,
        Vec3::new(3., 0., 0.)
    );
    assert_eq!(script.state.borrow().component_runs, 2);
}

#[test]
fn block_components_preserve_accessors_child_identity_and_owned_cleanup() {
    let mut script = GameScript::new(source(
        r#"
        local cleaned=0
        local Child=engine.component(function(props)
            local clicks,set_clicks=engine.create_signal(0)
            engine.on_cleanup(function() cleaned+=1 end)
            return engine.block(model,{cell=props.cell,occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=clicks()/4,g=0,b=0} end,
                on_click=function(event)
                    event.stop_propagation()
                    set_clicks(clicks()+1)
                end})
        end)
        local first=Child({cell={x=2,y=0,z=0}})
        local second=Child({cell={x=4,y=0,z=0}})
        local children,set_children=engine.create_signal({first,second})
        local cell,set_cell=engine.create_signal({x=0,y=0,z=0})
        local Frame=engine.block_component(model,{
            occupied_cells={{x=0,y=0,z=0}},cell=cell,
            children={engine.block(model,{cell={x=10,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})},
        })
        local step=0
        local unmount=engine.mount(Frame({children=children,on_click=function()
            step+=1
            if step==1 then
                set_cell({x=1,y=0,z=0})
                set_children({second,first})
            else
                set_children({second})
            end
        end}))
        return function()
            if cleaned~=1 then child_cleanup_missing() end
            unmount()
        end
    "#,
    ))
    .unwrap();
    assert_eq!(script.spawn().unwrap().len(), 3);
    assert_eq!(
        click(&mut script, "block-3").unwrap().colors[0].color,
        [0.25, 0., 0.]
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
    assert_eq!(changes.moves.len(), 3);
    assert_eq!(
        changes
            .orders
            .iter()
            .find(|order| order.parent.is_some())
            .unwrap()
            .children,
        vec!["block-3", "block-2"]
    );
    assert_eq!(
        script.state.borrow().placements["block-3"].world_cell,
        GridCell { x: 5, y: 0, z: 0 }
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert!(!script.has_click_handler("block-2"));
    assert_eq!(script.state.borrow().active_handlers, 2);
    assert_eq!(script.state.borrow().component_signals, 3);
    assert_eq!(script.state.borrow().component_bindings, 3);
    assert_eq!(
        click(&mut script, "block-3").unwrap().colors[0].color,
        [0.5, 0., 0.]
    );
    assert_eq!(script.state.borrow().component_runs, 3);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().active_handlers, 0);
}

#[test]
fn block_components_forward_default_children_and_allow_defaults_to_be_omitted() {
    let mut script = GameScript::new(source(
        r#"
        local Child=engine.block_component(model)
        local Frame=engine.block_component(model,{
            occupied_cells={{x=0,y=0,z=0}},
            children={Child({cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})},
        })
        return engine.mount(Frame())
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 2);
    assert_eq!(blocks[1].parent.as_deref(), Some("block-1"));
    assert_eq!(blocks[1].position, Vec3::new(2., 0., 0.));
    assert_eq!(script.state.borrow().component_runs, 2);
}

#[test]
fn block_components_reject_invalid_defaults_overrides_and_children() {
    for body in [
        "engine.block_component(model,42)",
        "engine.block_component(model,{})(42)",
        "engine.mount(engine.block_component(model,{occupied_cells={{x=0,y=0,z=0}},unknown=true})())",
        "engine.mount(engine.block_component(model,{occupied_cells={{x=0,y=0,z=0}}})({unknown=true}))",
        "engine.mount(engine.block_component(model,{cell={x=0,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})({cell={x=1}}))",
        "engine.mount(engine.block_component(model,{occupied_cells={{x=0,y=0,z=0}}})({children=function() return {} end}))",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
    }
}

#[test]
fn component_calls_only_declare_and_cell_signals_keep_the_same_instance() {
    let mut script = GameScript::new(source(
        r#"
        local calls=0
        local cell,set_cell=engine.create_signal({x=0,y=0,z=0})
        local Box=engine.component(function(props)
            calls+=1
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},cell=props.cell,
                on_click=function(event)
                    if calls~=1 then component_ran_again() end
                    set_cell(function(previous) return {x=previous.x+1,y=0,z=0} end)
                end})
        end)
        local root=Box({cell=cell})
        if calls~=0 then component_ran_before_mount() end
        return engine.mount(root)
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    for x in 1..=5 {
        let changes = click(&mut script, "block-1").unwrap();
        assert!(changes.spawns.is_empty());
        assert!(changes.despawns.is_empty());
        assert_eq!(changes.moves.len(), 1);
        assert_eq!(changes.moves[0].position, Vec3::new(x as f32, 0., 0.));
        assert_eq!(
            script.state.borrow().occupied.keys().next().unwrap().1,
            GridCell { x, y: 0, z: 0 }
        );
        assert_eq!(script.state.borrow().instances.len(), 1);
        assert_eq!(script.state.borrow().active_handlers, 1);
    }
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn reordering_child_declarations_preserves_identity_state_and_subscriptions() {
    let mut script = GameScript::new(source(
        r#"
        local runs=0
        local Child=engine.component(function(props)
            runs+=1
            local clicks=0
            return engine.block(model,{cell=props.cell,occupied_cells={{x=0,y=0,z=0}},
                on_click=function(event)
                    event.stop_propagation()
                    clicks+=1
                    event.target.set_color({r=clicks/4,g=0,b=0})
                    if runs~=2 then child_recreated() end
                end})
        end)
        local Root=engine.component(function()
            local first=Child({cell={x=2,y=0,z=0}})
            local second=Child({cell={x=4,y=0,z=0}})
            local children,set_children=engine.create_signal({first,second})
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},
                on_click=function() set_children(function(old) return {old[2],old[1]} end) end
            },children)
        end)
        return engine.mount(Root())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.25, 0., 0.]
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
    assert!(changes.moves.is_empty());
    assert_eq!(
        changes
            .orders
            .iter()
            .find(|order| order.parent.is_some())
            .unwrap()
            .children,
        vec!["block-3", "block-2"]
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.5, 0., 0.]
    );
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().instances.len(), 3);
    assert_eq!(script.state.borrow().active_handlers, 3);
    assert_eq!(script.state.borrow().component_runs, 3);
}

#[test]
fn child_arrays_add_remove_and_cleanup_without_reusing_dead_handles() {
    let mut script=GameScript::new(source(r#"
        local calls=0
        local Child=engine.component(function()
            calls+=1
            return engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
        end)
        local Root=engine.component(function()
            local children,set_children=engine.create_signal({Child()})
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
                if #children()==0 then set_children({Child()}) else set_children({}) end
            end},children)
        end)
        return engine.mount(Root())
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, vec!["block-2"]);
    assert_eq!(script.state.borrow().instances.len(), 1);
    assert_eq!(script.state.borrow().active_handlers, 1);
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.spawns[0].id, "block-3");
    assert!(!script.has_click_handler("block-2"));
    assert!(script.has_click_handler("block-3"));
    script.shutdown().now_or_never().unwrap().unwrap();
    assert!(script.state.borrow().instances.is_empty());
}

#[test]
fn collision_rejects_the_entire_move_without_releasing_old_occupancy() {
    let mut script=GameScript::new(source(r#"
        local cell,set_cell=engine.create_signal({x=0,y=0,z=0})
        local Box=engine.component(function(props)
            return engine.block(model,{cell=props.cell,occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},
                on_click=function() set_cell({x=1,y=0,z=0}) end})
        end)
        engine.mount({Box({cell=cell}),engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})})
    "#)).unwrap();
    script.spawn().unwrap();
    let old = script.state.borrow().occupied.clone();
    assert!(click(&mut script, "block-1").unwrap_err().contains("점유"));
    assert_eq!(script.state.borrow().occupied, old);
    assert_eq!(
        script.state.borrow().placements["block-1"].position,
        Vec3::ZERO
    );
    assert!(script.state.borrow().commands.is_empty());
}

#[test]
fn parent_and_child_cells_are_resolved_from_the_final_batch_values() {
    let mut script = GameScript::new(source(
        r#"
        local root,set_root=engine.create_signal({x=0,y=0,z=0})
        local child,set_child=engine.create_signal({x=2,y=0,z=0})
        local Root=engine.component(function()
            return engine.block(model,{cell=root,occupied_cells={{x=0,y=0,z=0}},on_click=function()
                set_root({x=10,y=0,z=0})
                set_child({x=3,y=0,z=0})
            end},engine.block(model,{cell=child,occupied_cells={{x=0,y=0,z=0}}}))
        end)
        return engine.mount(Root())
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.moves.len(), 2);
    assert_eq!(
        script.state.borrow().placements["block-2"].world_cell,
        GridCell { x: 13, y: 0, z: 0 }
    );
    assert_eq!(script.state.borrow().component_runs, 1);
}

#[test]
fn duplicate_and_sparse_children_are_rejected_instead_of_remounting() {
    for children in ["{child,child}", "{[1]=child,[3]=child}"] {
        let mut script=GameScript::new(source(&format!(r#"
            local child=engine.block(model,{{cell={{x=2,y=0,z=0}},occupied_cells={{{{x=0,y=0,z=0}}}}}})
            engine.mount(engine.block(model,{{occupied_cells={{{{x=0,y=0,z=0}}}}}},{children}))
        "#))).unwrap();
        assert!(script.spawn().is_err(), "{children}");
    }
}

#[test]
fn moving_self_overlap_and_two_block_swaps_use_the_final_batch_occupancy() {
    let mut script=GameScript::new(source(r#"
        local a,set_a=engine.create_signal({x=0,y=0,z=0})
        local b,set_b=engine.create_signal({x=3,y=0,z=0})
        local Box=engine.component(function(props)
            return engine.block(model,{cell=props.cell,occupied_cells={{x=0,y=0,z=0},{x=1,y=0,z=0}},on_click=props.on_click})
        end)
        return engine.mount({
            Box({cell=a,on_click=function() set_a({x=3,y=0,z=0});set_b({x=0,y=0,z=0}) end}),
            Box({cell=b}),
        })
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.moves.len(), 2);
    assert_eq!(script.state.borrow().occupied.len(), 4);
    assert_eq!(script.state.borrow().placements["block-1"].world_cell.x, 3);
    assert_eq!(script.state.borrow().placements["block-2"].world_cell.x, 0);
}

#[test]
fn a_batch_that_returns_to_its_original_cell_does_not_emit_a_move() {
    let mut script=GameScript::new(source(r#"
        local cell,set_cell=engine.create_signal({x=0,y=0,z=0})
        engine.mount(engine.block(model,{cell=cell,occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_cell({x=1,y=0,z=0})
            set_cell({x=0,y=0,z=0})
        end}))
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        WorldChanges::default()
    );
}

#[test]
fn removed_children_release_their_signals_bindings_and_cleanup_once() {
    let mut script = GameScript::new(source(
        r#"
        local cleanups=0
        local Child=engine.component(function()
            local cell=engine.create_signal({x=2,y=0,z=0})
            engine.on_cleanup(function() cleanups+=1 end)
            return engine.block(model,{cell=cell,occupied_cells={{x=0,y=0,z=0}}})
        end)
        local children,set_children=engine.create_signal({Child()})
        engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_children({})
        end},children))
        return function()
            if cleanups~=1 then cleanup_count_is_wrong() end
        end
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().component_signals, 2);
    assert_eq!(script.state.borrow().component_bindings, 2);
    click(&mut script, "block-1").unwrap();
    assert_eq!(script.state.borrow().component_signals, 1);
    assert_eq!(script.state.borrow().component_bindings, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn replacing_a_full_child_array_does_not_exceed_the_live_instance_limit() {
    let mut script=GameScript::new(source(r#"
        local function boxes()
            local nodes={}
            for x=1,15 do nodes[x]=engine.block(model,{cell={x=x,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end}) end
            return nodes
        end
        local children,set_children=engine.create_signal(boxes())
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_children(boxes()) end},children))
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns.len(), 15);
    assert_eq!(changes.despawns.len(), 15);
    assert_eq!(script.state.borrow().instances.len(), 16);
    assert_eq!(script.state.borrow().occupied.len(), 16);
    assert_eq!(script.state.borrow().active_handlers, 16);
}

#[test]
fn declarative_options_are_snapshotted_before_later_mutations() {
    let mut script = GameScript::new(source(
        r#"
        local cell={x=0,y=0,z=0}
        local node=engine.block(model,{cell=cell,occupied_cells={{x=0,y=0,z=0}}})
        cell.x=20
        engine.mount(node)
    "#,
    ))
    .unwrap();
    assert_eq!(script.spawn().unwrap()[0].position, Vec3::ZERO);
}

#[test]
fn reactive_reads_and_signal_updaters_cannot_mutate_the_engine() {
    for body in [
        "cell=function() engine.create_block({model=model,occupied_cells={{x=0,y=0,z=0}}});return {x=0,y=0,z=0} end",
        "on_click=function() set_cell(function(old) engine.create_block({model=model,occupied_cells={{x=0,y=0,z=0}}});return old end) end,cell=cell",
    ] {
        let mut script = GameScript::new(source(&format!(
            r#"
            local cell,set_cell=engine.create_signal({{x=0,y=0,z=0}})
            engine.mount(engine.block(model,{{occupied_cells={{{{x=0,y=0,z=0}}}},{body}}}))
        "#
        )))
        .unwrap();
        let error = match script.spawn() {
            Err(error) => error,
            Ok(_) => click(&mut script, "block-1").unwrap_err(),
        };
        assert!(error.contains("반응성 조회"), "{error}");
    }
}

#[test]
fn duplicate_dynamic_children_fail_before_changing_occupied_cells() {
    let mut script=GameScript::new(source(r#"
        local child=engine.block(model,{cell={x=2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        local children,set_children=engine.create_signal({child})
        engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_children({child,child}) end},children))
    "#)).unwrap();
    script.spawn().unwrap();
    let old = script.state.borrow().occupied.clone();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("같은 자식")
    );
    assert_eq!(script.state.borrow().occupied, old);
}

#[test]
fn the_same_root_declaration_can_be_remounted_after_unmount_in_one_action() {
    let mut script = GameScript::new(source(
        r#"
        local runs=0
        local Box=engine.component(function()
            runs+=1
            return engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
        end)
        local node=Box()
        local unmount=engine.mount(node)
        unmount()
        engine.mount(node)
        if runs~=2 then invalid_remount_count() end
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks.len(), 1);
    assert_eq!(blocks[0].id, "block-2");
    assert_eq!(script.state.borrow().instances.len(), 1);
    assert_eq!(script.state.borrow().active_handlers, 1);
}

#[test]
fn removing_sibling_components_cleans_their_scopes_in_reverse_creation_order() {
    let mut script=GameScript::new(source(r#"
        local log=0
        local Child=engine.component(function(props)
            engine.on_cleanup(function() log=log*10+props.index end)
            return engine.block(model,{cell={x=props.index*2,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        local children,set_children=engine.create_signal({Child({index=1}),Child({index=2})})
        engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_children({}) end},children))
        return function() if log~=21 then invalid_cleanup_order() end end
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    script.shutdown().now_or_never().unwrap().unwrap();
}
