use super::*;

#[test]
fn ancestor_route_tracks_subscription_membership_changes() {
    let mut script = new_script(
        r#"return function()
            local root = fixture_block({color={0,0,0}})
            local middle = fixture_block({parent=root,color={0,0,0}})
            fixture_block({parent=middle,color={0,0,0}})
            local added = false
            root.subscribe("click", function()
                root.set_color({r=1,g=0,b=0})
                if not added then
                    added = true
                    local dispose
                    dispose = middle.subscribe("click", function(event)
                        event.current_target.set_color({r=0,g=1,b=0})
                        dispose()
                    end)
                end
            end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    for expected in [vec!["block-1"], vec!["block-2", "block-1"], vec!["block-1"]] {
        assert!(script.has_click_handler("block-3"));
        let actual: Vec<_> = click(&mut script, "block-3")
            .unwrap()
            .into_iter()
            .map(|change| change.target)
            .collect();
        assert_eq!(actual, expected);
    }
}

#[test]
fn negative_ancestor_queries_refresh_after_cross_branch_changes() {
    let mut script = new_script(
            r#"return function()
            local root=fixture_block({color={0,0,0}})
            fixture_block({parent=root,color={0,0,0}})
            local other=fixture_block({color={0,0,0}})
            local dispose
            other.subscribe("click",function()
                if dispose then dispose(); dispose=nil
                else dispose=root.subscribe("click",function() root.set_color({r=1,g=0,b=0}) end) end
            end)
        end"#
                .into(),
        )
        .unwrap();
    script.spawn().unwrap();
    assert!(!script.has_click_handler("block-2"));
    assert!(!script.has_click_handler("block-2"));
    click(&mut script, "block-3").unwrap();
    assert!(script.has_click_handler("block-2"));
    assert_eq!(click(&mut script, "block-2").unwrap().len(), 1);
    click(&mut script, "block-3").unwrap();
    assert!(!script.has_click_handler("block-2"));
    assert!(!script.has_click_handler("block-2"));
    click(&mut script, "block-3").unwrap();
    assert!(script.has_click_handler("block-2"));
}

#[test]
fn cancelling_a_middle_pending_subscription_preserves_registration_order() {
    let mut script = new_script(
        r#"return function()
            local block=fixture_block({color={0,0,0}})
            block.subscribe("click",function() block.set_color({r=1,g=0,b=0}) end)
            local dispose=block.subscribe("click",function() missing_callback() end)
            block.subscribe("click",function() block.set_color({r=0,g=0,b=1}) end)
            block.subscribe("click",function() block.set_color({r=1,g=1,b=0}) end)
            dispose()
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    let colors: Vec<_> = click(&mut script, "block-1")
        .unwrap()
        .into_iter()
        .map(|change| change.color)
        .collect();
    assert_eq!(
        colors,
        vec![[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [1.0, 1.0, 0.0]]
    );
}

#[test]
fn cancelling_an_initial_ancestor_subscription_keeps_future_queries_current() {
    let mut script = new_script(
        r#"return function()
            local root=fixture_block({color={0,0,0}})
            fixture_block({parent=root,color={0,0,0}})
            local other=fixture_block({color={0,0,0}})
            local dispose=root.subscribe("click",function() missing_callback() end)
            dispose()
            other.subscribe("click",function()
                root.subscribe("click",function() root.set_color({r=1,g=0,b=0}) end)
            end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(!script.has_click_handler("block-2"));
    click(&mut script, "block-3").unwrap();
    assert!(script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-2").unwrap()[0].color,
        [1.0, 0.0, 0.0]
    );
}

#[test]
fn captured_subscribe_remains_bound_after_reading_another_blocks_method() {
    let mut script = new_script(
        r#"return function()
            local first=fixture_block({color={0,0,0}})
            local subscribe=first.subscribe
            local second=fixture_block({color={0,0,0}})
            second.subscribe("click",function(event) event.target.set_color({r=0,g=0,b=1}) end)
            subscribe("click",function(event) event.target.set_color({r=1,g=0,b=0}) end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        vec![ColorChange {
            target: "block-1".into(),
            color: [1.0, 0.0, 0.0]
        }]
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap(),
        vec![ColorChange {
            target: "block-2".into(),
            color: [0.0, 0.0, 1.0]
        }]
    );
}

#[test]
fn repeated_rebinding_preserves_order_and_bounds_retired_slots() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 0}})
            block.subscribe("click", function() block.set_color({r=1,g=0,b=0}) end)
            local dispose
            local function changing()
                block.set_color({r=0,g=1,b=0})
                dispose()
                dispose = block.subscribe("click", changing)
            end
            dispose = block.subscribe("click", changing)
            block.subscribe("click", function() block.set_color({r=0,g=0,b=1}) end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    for index in 0..64 {
        let colors: Vec<_> = click(&mut script, "block-1")
            .unwrap()
            .into_iter()
            .map(|change| change.color)
            .collect();
        let expected = if index == 0 {
            vec![[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
        } else {
            vec![[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, 1.0, 0.0]]
        };
        assert_eq!(colors, expected);
        let state = script.state.borrow();
        let slots: Table = state.event_nodes["block-1"]
            .header
            .raw_get("subscriptions")
            .unwrap();
        assert!(slots.raw_len() <= 6, "retired slots grew without bound");
    }
}

#[test]
fn disposed_unpublished_subscriptions_never_run() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 0}})
            for index = 1, 64 do
                local dispose = block.subscribe("click", function() missing_function() end)
                dispose()
                dispose()
            end
            block.subscribe("click", function() block.set_color({r=0,g=1,b=0}) end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap()[0].color,
        [0.0, 1.0, 0.0]
    );
    assert_eq!(
        click(&mut script, "block-1").unwrap()[0].color,
        [0.0, 1.0, 0.0]
    );
}

#[test]
fn subscription_changes_are_visible_across_targets_only_on_the_next_click() {
    let mut script = new_script(r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            local first = fixture_block({parent = parent, color = {0, 0, 0}})
            local second = fixture_block({parent = parent, color = {0, 0, 0}})
            local visits = 0
            local saved
            local dispose = parent.subscribe("click", function() parent.set_color({r=1,g=0,b=0}) end)
            first.subscribe("click", function(event)
                visits += 1
                if not saved then saved = event end
                if visits == 2 then
                    dispose()
                    parent.subscribe("click", function() parent.set_color({r=0,g=1,b=0}) end)
                end
            end)
            second.subscribe("click", function()
                if saved.target ~= first or saved.current_target ~= first then missing_function() end
            end)
        end"#.into()).unwrap();
    script.spawn().unwrap();
    assert_eq!(
        click(&mut script, "block-2").unwrap()[0].color,
        [1.0, 0.0, 0.0]
    );
    assert_eq!(
        click(&mut script, "block-3").unwrap()[0].color,
        [1.0, 0.0, 0.0]
    );
    assert!(click(&mut script, "block-2").unwrap().is_empty());
    assert_eq!(
        click(&mut script, "block-3").unwrap()[0].color,
        [0.0, 1.0, 0.0]
    );
}

#[test]
fn subscription_changes_during_bubbling_take_effect_on_the_next_event() {
    let mut script = new_script(
        r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            local child = fixture_block({parent = parent, color = {0, 0, 0}})
            local dispose = parent.subscribe("click", function() missing_function() end)
            local first = true
            child.subscribe("click", function()
                child.set_color({r=1,g=0,b=0})
                if first then
                    first = false
                    dispose()
                    parent.subscribe("click", function() parent.set_color({r=0,g=1,b=0}) end)
                end
            end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(click(&mut script, "block-2").unwrap().len(), 1);
    let changes = click(&mut script, "block-2").unwrap();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[1].target, "block-1");
}

#[test]
fn all_callbacks_run_in_registration_order() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.subscribe("click", function() block.set_color({r=1,g=0,b=0}) end)
            block.subscribe("click", function() block.set_color({r=0,g=1,b=0}) end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[0].color, [1.0, 0.0, 0.0]);
    assert_eq!(changes[1].color, [0.0, 1.0, 0.0]);
}

#[test]
fn disposing_one_subscription_is_idempotent_and_keeps_other_listeners() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            local dispose
            dispose = block.subscribe("click", function()
                block.set_color({r=1,g=0,b=0})
                dispose()
                dispose()
            end)
            block.subscribe("click", function() block.set_color({r=0,g=1,b=0}) end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(click(&mut script, "block-1").unwrap().len(), 2);
    assert_eq!(
        click(&mut script, "block-1").unwrap(),
        vec![ColorChange {
            target: "block-1".into(),
            color: [0.0, 1.0, 0.0],
        }]
    );
}

#[test]
fn disposed_callbacks_are_skipped_and_new_callbacks_wait_until_next_event() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            local dispose_next
            local first_click = true
            block.subscribe("click", function()
                block.set_color({r=1,g=0,b=0})
                if first_click then
                    first_click = false
                    dispose_next()
                    block.subscribe("click", function() block.set_color({r=0,g=1,b=0}) end)
                end
            end)
            dispose_next = block.subscribe("click", function() missing_function() end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert_eq!(click(&mut script, "block-1").unwrap().len(), 1);
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[1].color, [0.0, 1.0, 0.0]);
}

#[test]
fn last_dispose_removes_binding_and_bound_setter_works_in_entry() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.set_color({r=1,g=0,b=0})
            local dispose = block.subscribe("click", function() missing_function() end)
            dispose()
            dispose()
        end"#
            .into(),
    )
    .unwrap();
    assert_eq!(script.spawn().unwrap()[0].color, [1.0, 0.0, 0.0]);
    assert!(!script.has_click_handler("block-1"));
    assert!(click(&mut script, "block-1").unwrap().is_empty());
}
