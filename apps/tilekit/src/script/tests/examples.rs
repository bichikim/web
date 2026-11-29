use super::*;

#[test]
fn returned_entry_registers_a_closure_on_the_spawned_block() {
    let mut script = new_script(std::fs::read_to_string("assets/block.luau").unwrap()).unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks[0].position, Vec3::ZERO);
    assert!(script.has_click_handler(&blocks[0].id));
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        vec![ColorChange {
            target: "block-1".into(),
            color: [1.0, 0.45, 0.18],
        }]
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap()[0].color,
        [0.3, 0.85, 0.55]
    );
    assert!(script.spawn().is_err());
}

#[test]
fn dev_child_array_edits_preserve_survivors_and_release_removed_subscriptions() {
    let mut script =
        GameScript::new(std::fs::read_to_string("assets/block.luau").unwrap()).unwrap();
    script.spawn().unwrap();
    let original_ids = script.state.borrow().blocks.clone();
    let original_subscriptions = script.state.borrow().event_nodes["block-2"]
        .live
        .keys()
        .copied()
        .collect::<Vec<_>>();
    let signals = script.state.borrow().component_signals;
    let bindings = script.state.borrow().component_bindings;
    let initial_runs = script.state.borrow().component_runs;
    let initial_effect_runs = script.state.borrow().effect_runs;
    let colors = [[0.25, 0.55, 1.0], [1.0, 0.45, 0.18], [0.3, 0.85, 0.55]];
    for round in 0..12 {
        assert!(click(&mut script, "block-2").unwrap().is_empty());
        click(&mut script, "block-3").unwrap();
        let added = script
            .state
            .borrow()
            .blocks
            .difference(&original_ids)
            .next()
            .unwrap()
            .clone();
        assert_eq!(
            script.state.borrow().component_runs,
            initial_runs + 1 + round
        );
        assert_eq!(script.state.borrow().active_handlers, 4);
        assert_eq!(script.state.borrow().list_entries, 3);
        assert!(script.state.borrow().list_keys.ends_with("30"));
        assert!(script.component_preview().contains("블록 4 · 구독 4"));
        assert!(script.has_click_handler(&added));
        // Populate the removed child's dispatch cache before removing it.
        assert!(click(&mut script, &added).unwrap().is_empty());
        assert_eq!(click(&mut script, &added).unwrap()[0].color, colors[1]);
        click(&mut script, "block-1").unwrap();
        let order = script
            .state
            .borrow()
            .managed_orders
            .iter()
            .find(|order| order.parent.as_deref() == Some("block-1"))
            .unwrap()
            .children
            .clone();
        assert_eq!(order.first(), Some(&added));
        assert!(script.state.borrow().list_keys.starts_with("30 →"));
        assert_eq!(
            click(&mut script, "block-3").unwrap()[0].color,
            colors[(round + 1) % 3]
        );
        assert!(!script.has_click_handler(&added));
        assert!(
            script
                .handles
                .raw_get::<mlua::Value>(added.as_str())
                .unwrap()
                .is_nil()
        );
        {
            let state = script.state.borrow();
            assert_eq!(state.blocks, original_ids);
            assert_eq!(state.instances.len(), 3);
            assert_eq!(state.active_handlers, 3);
            assert_eq!(state.component_signals, signals);
            assert_eq!(state.component_bindings, bindings);
            assert_eq!(state.component_runs, initial_runs + 1 + round);
            assert!(!state.event_nodes.contains_key(&added));
            assert!(!state.placements.contains_key(&added));
            assert!(!state.parents.contains_key(&added));
            assert!(!state.occupied.values().any(|id| id == &added));
            assert_eq!(
                state.event_nodes["block-2"]
                    .live
                    .keys()
                    .copied()
                    .collect::<Vec<_>>(),
                original_subscriptions
            );
            assert_eq!(
                state
                    .managed_orders
                    .iter()
                    .find(|order| order.parent.as_deref() == Some("block-1"))
                    .unwrap()
                    .children,
                order
                    .into_iter()
                    .filter(|id| id != &added)
                    .collect::<Vec<_>>()
            );
        }
        assert_eq!(
            click(&mut script, "block-2").unwrap()[0].color,
            colors[(round + 1) % 3]
        );
        assert_eq!(
            script.state.borrow().placements["block-2"].world_cell,
            GridCell { x: 2, y: 0, z: 0 }
        );
        assert!(script.component_preview().contains("블록 3 · 구독 3"));
        assert_eq!(script.state.borrow().component_effects, 3);
        assert_eq!(script.state.borrow().list_entries, 2);
        assert_eq!(
            script.state.borrow().list_keys,
            if round % 2 == 0 {
                "10 → 20"
            } else {
                "20 → 10"
            }
        );
        assert_eq!(
            script.state.borrow().effect_runs,
            initial_effect_runs + (round + 1) * 5
        );
        assert_eq!(script.state.borrow().effect_cleanups, (round + 1) * 5);
    }
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().active_handlers, 0);
}

#[test]
fn callbacks_retain_captured_block_and_local_state() {
    let mut script = new_script(
        r#"return function()
            local first = fixture_block({color = {0, 0, 1}})
            local second = fixture_block({color = {1, 0, 0}})
            local count = 0
            second.subscribe("click", function(event)
                count += 1
                if event.kind ~= nil or event.target.id ~= second.id or event.clicks ~= nil then
                    missing_function()
                end
                first.set_color({r=0,g=count / 10,b=0})
            end)
        end"#
            .into(),
    )
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert!(!script.has_click_handler(&blocks[0].id));
    assert!(script.has_click_handler(&blocks[1].id));
    assert!(click(&mut script, "block-1").unwrap().is_empty());
    assert_eq!(
        click(&mut script, "block-2").unwrap()[0],
        ColorChange {
            target: "block-1".into(),
            color: [0.0, 0.1, 0.0]
        }
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap()[0].color,
        [0.0, 0.2, 0.0]
    );
}
