use super::*;

#[test]
fn click_queries_are_lazy_cached_and_expire_after_the_callback() {
    let mut script = new_script(r#"return function()
            local block = fixture_block({color = {0, 0, 0}})
            local previous
            block.subscribe("click", function(event)
                if previous then local expired = previous.local_position end
                if event.button ~= "secondary" or event.screen_position.x ~= 20 then missing_function() end
                if event.hit ~= event.hit or event.hit.position.z ~= 3 then missing_function() end
                if event.local_position ~= event.local_position or event.local_position.x ~= 2 then missing_function() end
                if event.raycast_all() ~= event.raycast_all() or event.raycast_all()[1].target.id ~= block.id then missing_function() end
                previous = event
            end)
        end"#.into()).unwrap();
    script.spawn().unwrap();
    let local_calls = Cell::new(0);
    let ray_calls = Cell::new(0);
    let mut local = |_: &str, point: Vec3| {
        local_calls.set(local_calls.get() + 1);
        Ok(point + Vec3::X)
    };
    let mut raycast = || {
        ray_calls.set(ray_calls.get() + 1);
        Ok(vec![RayHit {
            target: "block-1".into(),
            hit: SurfaceHit {
                position: Some(Vec3::ONE),
                normal: Some(Vec3::Y),
                distance: 1.0,
            },
        }])
    };
    let input = ClickInput {
        target: "block-1".into(),
        button: bevy::picking::pointer::PointerButton::Secondary,
        screen_position: Vec2::new(20.0, 30.0),
        hit: Some(SurfaceHit {
            position: Some(Vec3::new(1.0, 2.0, 3.0)),
            normal: Some(Vec3::Y),
            distance: 4.0,
        }),
    };
    script
        .click(
            input,
            ClickQueries {
                local_position: &mut local,
                raycast_all: &mut raycast,
            },
        )
        .unwrap();
    assert_eq!(local_calls.get(), 1);
    assert_eq!(ray_calls.get(), 1);
    assert!(click(&mut script, "block-1").is_err());
}

#[test]
fn event_fields_cannot_be_reassigned() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 0}})
            block.subscribe("click", function(event) event.current_target = nil end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    assert!(click(&mut script, "block-1").is_err());
}

#[test]
fn escaped_child_queries_cannot_run_in_a_parent_callback() {
    for access in [
        "saved.stop_propagation()",
        "saved.raycast_all()",
        "local value = saved.event.hit",
        "local value = saved.event.local_position",
    ] {
        let mut script = new_script(format!(r#"return function()
                local parent = fixture_block({{color = {{0, 0, 0}}}})
                local child = fixture_block({{parent = parent, color = {{0, 0, 0}}}})
                local saved
                child.subscribe("click", function(event)
                    saved = {{event = event, stop_propagation = event.stop_propagation, raycast_all = event.raycast_all}}
                    child.set_color({{r=1,g=0,b=0}})
                end)
                parent.subscribe("click", function() {access} end)
            end"#)).unwrap();
        script.spawn().unwrap();
        assert!(click(&mut script, "block-2").is_err(), "{access}");
        assert!(script.state.borrow().commands.is_empty());
    }
}

#[test]
fn bubbling_preserves_event_values_and_caches_queries_per_target() {
    let mut script = new_script(r#"return function()
            local parent = fixture_block({color = {0, 0, 0}})
            local child = fixture_block({parent = parent, color = {0, 0, 0}})
            local saved, hit, rays, point
            child.subscribe("click", function(event)
                saved, hit, rays, point = event, event.hit, event.raycast_all(), event.local_position
                if point.x ~= 2 or event.local_position ~= point then missing_function() end
            end)
            child.subscribe("click", function(event)
                if event ~= saved or event.local_position ~= point then missing_function() end
            end)
            parent.subscribe("click", function(event)
                if saved.target ~= child or saved.current_target ~= child then missing_function() end
                if saved.button ~= "primary" or saved.screen_position.x ~= 20 then missing_function() end
                if event.current_target ~= parent or event.hit ~= hit or event.raycast_all() ~= rays then missing_function() end
                if event.local_position.x ~= 1 or event.local_position == point then missing_function() end
                parent.set_color({r=0,g=1,b=0})
            end)
        end"#.into()).unwrap();
    script.spawn().unwrap();
    let local_calls = Cell::new(0);
    let ray_calls = Cell::new(0);
    let mut local = |id: &str, _: Vec3| {
        local_calls.set(local_calls.get() + 1);
        Ok(Vec3::new(if id == "block-1" { 1.0 } else { 2.0 }, 0.0, 0.0))
    };
    let mut raycast = || {
        ray_calls.set(ray_calls.get() + 1);
        Ok(Vec::new())
    };
    let changes = script
        .click(
            ClickInput {
                target: "block-2".into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::new(20.0, 30.0),
                hit: Some(SurfaceHit {
                    position: Some(Vec3::ONE),
                    normal: Some(Vec3::Y),
                    distance: 1.0,
                }),
            },
            ClickQueries {
                local_position: &mut local,
                raycast_all: &mut raycast,
            },
        )
        .unwrap();
    assert_eq!(local_calls.get(), 2);
    assert_eq!(ray_calls.get(), 1);
    assert_eq!(changes.colors[0].target, "block-1");
}

#[test]
fn unused_queries_do_not_run_and_event_values_are_readonly() {
    let mut script = new_script(
        r#"return function()
            local block = fixture_block({color = {0, 0, 0}})
            block.subscribe("click", function(event) event.screen_position.x = 12 end)
        end"#
            .into(),
    )
    .unwrap();
    script.spawn().unwrap();
    let mut local = |_: &str, _: Vec3| -> Result<Vec3, String> { panic!("unused local query") };
    let mut raycast = || -> Result<Vec<RayHit>, String> { panic!("unused ray query") };
    let input = ClickInput {
        target: "block-1".into(),
        button: bevy::picking::pointer::PointerButton::Primary,
        screen_position: Vec2::ZERO,
        hit: None,
    };
    assert!(
        script
            .click(
                input,
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast
                }
            )
            .is_err()
    );
}
