use super::*;

#[test]
fn pure_memo_cannot_dispose_a_click_subscription() {
    let mut script = new_script(
        r#"return function()
        local block = fixture_block({color = {0, 0, 1}})
        local dispose = block.subscribe("click", function() end)
        engine.create_memo(function()
            dispose()
            return 1
        end)
    end"#
            .into(),
    )
    .unwrap();
    assert!(script.start_layout().unwrap_err().contains("순수 계산"));
}

#[test]
fn pure_memo_cannot_stop_click_propagation() {
    let mut script = new_script(
        r#"return function()
        local parent = fixture_block({color = {0, 0, 1}})
        local child = fixture_block({color = {0, 0, 1}, parent = parent, cell = {x=1,y=0,z=0}})
        parent.subscribe("click", function() parent.set_color({r=1,g=0,b=0}) end)
        child.subscribe("click", function(event)
            engine.create_memo(function()
                event.stop_propagation()
                return 1
            end)
        end)
    end"#
            .into(),
    )
    .unwrap();
    script.start_layout().unwrap();
    assert!(
        click(&mut script, "block-2")
            .unwrap_err()
            .contains("반응성 조회")
    );
}

#[test]
fn an_invalid_parent_is_rejected_before_spawning_the_world() {
    let mut script = new_script(
        r#"return function()
            fixture_block({parent = "block-1", color = {0, 0, 0}})
        end"#
            .into(),
    )
    .unwrap();
    assert!(script.spawn().is_err());
}

#[test]
fn failed_callback_discards_commands_and_stops_script() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.subscribe("click", function()
                block.set_color({r=0,g=1,b=0})
                block.set_color({r=2,g=0,b=0})
            end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").unwrap_err().contains("색상"));
    assert!(script.state.borrow().commands.is_empty());
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("실행 중")
    );
}

#[test]
fn rejects_non_function_entry_and_invalid_bindings() {
    assert!(new_script("return {}".into()).is_err());
    for registration in [
        "block.subscribe(\"hover\", function() end)",
        "block.subscribe(\"click\", \"handler\")",
        "block.id = \"forged\"",
        "table.sort({})",
    ] {
        let mut script = new_script(format!(
            r#"return function()
                local block = fixture_block({{color = {{0, 0, 1}}}})
                {registration}
            end"#
        ))
        .unwrap();
        assert!(script.spawn().is_err());
    }
}

#[test]
fn infinite_loop_is_interrupted_in_entry_and_callback() {
    let mut script = new_script("return function() while true do end end".into()).unwrap();
    assert!(script.spawn().unwrap_err().contains("실행 예산"));
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.subscribe("click", function() while true do end end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("실행 예산")
    );
}

#[test]
fn full_layout_has_bounded_headroom_and_the_next_input_uses_the_normal_limit() {
    let mut script = new_script(
        r#"return function()
        local show, set_show = engine.create_signal(false)
        local checks = 0
        local Part = engine.component(function()
            engine.on_mount(function()
                for i = 1, 10500 do checks += i end
            end)
            return nil
        end)
        engine.on_action(function(action)
            if action == "cancel" then while true do end end
            set_show(true)
        end)
        return engine.mount(engine.when(show, Part())), function() return "" .. checks end
    end"#
            .into(),
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Down);
    script.dispatch_next_action().unwrap();
    script.flush_frame().unwrap();
    assert_eq!(script.example_preview(), "55130250");
    assert!((MAX_INTERRUPTS..MAX_LAYOUT_INTERRUPTS).contains(&script.interrupts.get()));

    script.queue_action(Action::Cancel);
    assert!(
        script
            .dispatch_next_action()
            .unwrap_err()
            .contains("실행 예산")
    );
    assert!(script.interrupts.get() <= MAX_INTERRUPTS + 2);
}

#[test]
fn infinite_mount_callback_still_stops_at_the_full_layout_limit() {
    let mut script = new_script(
        r#"return function()
        local show, set_show = engine.create_signal(false)
        local Part = engine.component(function()
            engine.on_mount(function() while true do end end)
        end)
        engine.on_action(function() set_show(true) end)
        return engine.mount(engine.when(show, Part()))
    end"#
            .into(),
    )
    .unwrap();
    script.start_layout().unwrap();
    script.queue_action(Action::Down);
    script.dispatch_next_action().unwrap();
    assert!(script.flush_frame().unwrap_err().contains("실행 예산"));
    assert!(script.interrupts.get() <= MAX_LAYOUT_INTERRUPTS + 4);
}
