use super::*;

#[test]
fn hud_updates_once_per_frame_and_is_removed_with_its_scope() {
    let mut script = GameScript::new(
        r#"return function()
            local balance, set_balance = engine.create_signal(12)
            local lamp, set_lamp = engine.create_signal(false)
            local anchor, set_anchor = engine.create_signal("top_left")
            local remove = engine.mount(engine.HUD({anchor = anchor, items = {
                {label = "소지금", text = function() return balance() .. "닢" end},
                {label = "등불", text = function() return if lamp() then "있음" else "없음" end},
                {label = "체력", icon = "♥", value = 7, max = 10},
            }}))
            engine.on_action(function(action)
                if action == "interact" then
                    set_balance(8)
                    set_balance(7)
                    set_lamp(true)
                    set_anchor("bottom_right")
                else
                    remove()
                end
            end)
        end"#
            .into(),
    )
    .unwrap();
    script.start_layout().unwrap();
    let component_runs = {
        let state = script.state.borrow();
        let panel = &state.hud.panels[&1];
        assert_eq!(state.hud.revision, 1);
        assert_eq!(panel.anchor, "top_left");
        assert_eq!(panel.items[0].text.as_deref(), Some("12닢"));
        assert_eq!(panel.items[1].text.as_deref(), Some("없음"));
        assert_eq!(panel.items[2].icon.as_deref(), Some("♥"));
        assert_eq!(
            panel.items[2].meter,
            Some(Meter {
                value: 7.0,
                max: 10.0
            })
        );
        state.component_runs
    };

    script.queue_action(Action::Interact);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    {
        let state = script.state.borrow();
        let panel = &state.hud.panels[&1];
        assert_eq!(state.hud.revision, 2);
        assert_eq!(state.component_runs, component_runs);
        assert_eq!(panel.anchor, "bottom_right");
        assert_eq!(panel.items[0].text.as_deref(), Some("7닢"));
        assert_eq!(panel.items[1].text.as_deref(), Some("있음"));
    }

    script.queue_action(Action::Cancel);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert!(script.state.borrow().hud.panels.is_empty());
}

#[test]
fn hud_rejects_invalid_meter_values_when_mounted() {
    let mut script = GameScript::new(
        r#"return function()
            return engine.mount(engine.HUD({items = {{label = "체력", value = 4, max = 3}}}))
        end"#
            .into(),
    )
    .unwrap();
    let error = script.start_layout().unwrap_err();
    assert!(error.contains("HUD 게이지"));
    assert!(script.state.borrow().hud.panels.is_empty());
}
