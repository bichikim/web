    #[test]
    fn cancelling_a_middle_pending_subscription_preserves_registration_order() {
        let mut script = GameScript::new(
            r#"return function()
            local block=engine.spawn_block({position={0,0,0},color={0,0,0}})
            block.subscribe("click",function() block.set_color({1,0,0}) end)
            local dispose=block.subscribe("click",function() missing_callback() end)
            block.subscribe("click",function() block.set_color({0,0,1}) end)
            block.subscribe("click",function() block.set_color({1,1,0}) end)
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
        let mut script = GameScript::new(
            r#"return function()
            local root=engine.spawn_block({position={0,0,0},color={0,0,0}})
            engine.spawn_block({parent=root,position={0,0,0},color={0,0,0}})
            local other=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local dispose=root.subscribe("click",function() missing_callback() end)
            dispose()
            other.subscribe("click",function()
                root.subscribe("click",function() root.set_color({1,0,0}) end)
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
        let mut script = GameScript::new(
            r#"return function()
            local first=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local subscribe=first.subscribe
            local second=engine.spawn_block({position={1,0,0},color={0,0,0}})
            second.subscribe("click",function(event) event.target.set_color({0,0,1}) end)
            subscribe("click",function(event) event.target.set_color({1,0,0}) end)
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
