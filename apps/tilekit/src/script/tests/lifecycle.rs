use super::*;

#[test]
fn later_browser_input_reports_the_original_script_failure() {
    let mut script = new_script(
        r#"return function()
        engine.on_action(function() engine.default_scene.block_at({x=0,y=0,z=1.5}) end)
    end"#
            .into(),
    )
    .unwrap();
    script.start_layout().unwrap();
    script.queue_action(Action::Down);
    let first = script.dispatch_next_action().unwrap_err();
    assert!(first.contains("격자 좌표는 허용 범위의 정수여야 합니다."));
    script.queue_action(Action::Down);
    script.dispatch_next_action().unwrap();
    assert_eq!(script.input_error(), first);
}

#[test]
fn shutdown_waits_for_rust_future_and_shares_one_cleanup_result() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            local dispose = block.subscribe("click", function() end)
            return function()
                record_cleanup()
                engine.next_frame()
                dispose()
            end
        end"#
            .into(),
    )
    .unwrap();
    let calls = Rc::new(Cell::new(0));
    let output = calls.clone();
    script
        .lua
        .globals()
        .set(
            "record_cleanup",
            script
                .lua
                .create_function(move |_, ()| {
                    output.set(output.get() + 1);
                    Ok(())
                })
                .unwrap(),
        )
        .unwrap();
    script.spawn().unwrap();
    let first = script.shutdown();
    let second = script.shutdown();
    assert!(first.clone().now_or_never().is_none());
    assert!(second.clone().now_or_never().is_none());
    assert_eq!(calls.get(), 1);
    assert!(script.state.borrow().phase == Phase::Stopping);
    assert!(click(&mut script, "block-1").is_err());
    script.advance_frame();
    assert!(first.now_or_never().unwrap().is_ok());
    assert!(second.now_or_never().unwrap().is_ok());
    assert!(script.shutdown().now_or_never().unwrap().is_ok());
    assert!(script.state.borrow().phase == Phase::Stopped);
    assert!(script.state.borrow().event_nodes.is_empty());
    assert!(
        script
            .handles
            .pairs::<String, AnyUserData>()
            .next()
            .is_none()
    );
    assert_eq!(calls.get(), 1);
}

#[test]
fn async_cleanup_failure_is_shared_after_the_wait_and_clears_subscriptions() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.subscribe("click", function() end)
            return function()
                engine.next_frame()
                missing_function()
            end
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    let first = script.shutdown();
    let second = script.shutdown();
    assert!(first.clone().now_or_never().is_none());
    script.advance_frame();
    let error = first.now_or_never().unwrap().unwrap_err();
    assert!(error.contains("nil"));
    assert_eq!(second.now_or_never().unwrap().unwrap_err(), error);
    assert_eq!(
        script.shutdown().now_or_never().unwrap().unwrap_err(),
        error
    );
    assert!(script.state.borrow().event_nodes.is_empty());
    assert!(
        script
            .handles
            .pairs::<String, AnyUserData>()
            .next()
            .is_none()
    );
    assert!(script.state.borrow().phase == Phase::Stopped);
}

#[test]
fn bevy_exit_runs_cleanup_before_releasing_the_script() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            local dispose = block.subscribe("click", function() end)
            return function()
                engine.next_frame()
                dispose()
            end
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    let script = Rc::new(RefCell::new(script));
    let mut app = App::new();
    app.add_plugins(bevy::app::TaskPoolPlugin::default())
        .add_message::<bevy::window::WindowCloseRequested>()
        .insert_non_send(script.clone())
        .add_systems(PreUpdate, crate::advance_script_frame)
        .add_systems(Last, crate::shutdown_script);
    let window = app.world_mut().spawn(Window::default()).id();
    app.update();
    assert!(script.borrow().cleanup.is_some());
    app.world_mut()
        .write_message(bevy::window::WindowCloseRequested { window });
    app.update();
    assert!(app.should_exit().is_none());
    assert!(app.world().get_entity(window).is_ok());
    for _ in 0..8 {
        if app.should_exit().is_none() {
            app.update();
        }
    }
    assert!(matches!(
        app.should_exit(),
        Some(bevy::app::AppExit::Success)
    ));
    assert!(app.world().get_entity(window).is_err());
    assert!(script.borrow().state.borrow().phase == Phase::Stopped);
    assert!(!script.borrow().has_click_handler("block-1"));
}

#[test]
fn returned_cleanup_runs_once_with_captured_state_before_vm_teardown() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            local count = 0
            local dispose = block.subscribe("click", function() count += 1 end)
            return function()
                dispose()
                record_cleanup(count)
            end
        end"#
            .into(),
    )
    .unwrap();
    let recorded = Rc::new(Cell::new(None));
    let output = recorded.clone();
    script
        .lua
        .globals()
        .set(
            "record_cleanup",
            script
                .lua
                .create_function(move |_, count: u32| {
                    if output.replace(Some(count)).is_some() {
                        return Err(mlua::Error::runtime("종료 함수가 중복 실행됐습니다."));
                    }
                    Ok(())
                })
                .unwrap(),
        )
        .unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    click(&mut script, "block-1").unwrap();
    assert_eq!(recorded.get(), None);
    script.shutdown().now_or_never().unwrap().unwrap();
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(recorded.get(), Some(2));
    assert!(!script.has_click_handler("block-1"));
    assert!(click(&mut script, "block-1").is_err());
    drop(script);
    assert_eq!(recorded.get(), Some(2));
}

#[test]
fn shutdown_clears_subscriptions_even_if_cleanup_exceeds_budget() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 1}})
            block.subscribe("click", function() end)
            return function() while true do end end
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(
        script
            .shutdown()
            .now_or_never()
            .unwrap()
            .unwrap_err()
            .contains("실행 예산")
    );
    assert!(script.state.borrow().event_nodes.is_empty());
    assert!(
        script
            .handles
            .pairs::<String, AnyUserData>()
            .next()
            .is_none()
    );
    assert!(script.shutdown().now_or_never().unwrap().is_err());
}

#[test]
fn entry_may_return_nil_but_other_cleanup_types_are_rejected() {
    for value in ["nil", "42"] {
        let mut script = new_script(format!(
            r#"return function()
                fixture_block({{color = {{0, 0, 1}}}})
                return {value}
            end"#
        ))
        .unwrap();
        assert_eq!(script.spawn().is_ok(), value == "nil");
        script.shutdown().now_or_never().unwrap().unwrap();
    }
}
