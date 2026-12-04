use super::*;

#[test]
fn click_bubbles_to_ancestors_with_a_stable_original_target() {
    let mut script = new_script(r#"return function()
            local root = fixture_block({color = {0, 0, 0}})
            local parent = fixture_block({parent = root, color = {0, 0, 0}})
            local child = fixture_block({parent = parent, color = {0, 0, 0}})
            child.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= child then missing_function() end
                event.current_target.set_color({r=1,g=0,b=0})
            end)
            parent.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= parent then missing_function() end
                event.current_target.set_color({r=0,g=1,b=0})
            end)
            root.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= root then missing_function() end
                event.current_target.set_color({r=0,g=0,b=1})
            end)
        end"#.into()).unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks[2].parent.as_deref(), Some("block-2"));
    let changes = click(&mut script, "block-3").unwrap();
    assert_eq!(
        changes
            .iter()
            .map(|change| change.target.as_str())
            .collect::<Vec<_>>(),
        vec!["block-3", "block-2", "block-1"]
    );
}

#[test]
fn stopping_propagation_keeps_siblings_but_skips_parents() {
    let mut script = new_script(r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            local child = fixture_block({parent = parent, color = {0, 0, 0}})
            child.subscribe("click", function(event) event.stop_propagation(); child.set_color({r=1,g=0,b=0}) end)
            child.subscribe("click", function() child.set_color({r=0,g=1,b=0}) end)
            parent.subscribe("click", function() missing_function() end)
        end"#.into()).unwrap();
    script.spawn().unwrap();
    assert_eq!(click(&mut script, "block-2").unwrap().len(), 2);
}

#[test]
fn ancestor_without_a_child_subscription_receives_the_click() {
    let mut script = new_script(
            r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            fixture_block({parent = parent, color = {0, 0, 0}})
            parent.subscribe("click", function(event) event.current_target.set_color({r=0,g=1,b=0}) end)
        end"#
                .into(),
        )
        .unwrap();
    script.spawn().unwrap();
    assert_eq!(click(&mut script, "block-2").unwrap()[0].target, "block-1");
}

#[test]
fn an_ancestor_error_discards_commands_from_the_entire_chain() {
    let mut script = new_script(
        r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            local child = fixture_block({parent = parent, color = {0, 0, 0}})
            child.subscribe("click", function() child.set_color({r=1,g=0,b=0}) end)
            parent.subscribe("click", function() missing_function() end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-2").is_err());
    assert!(script.state.borrow().commands.is_empty());
}
