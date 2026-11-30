    #[test]
    fn negative_ancestor_queries_refresh_after_cross_branch_changes() {
        let mut script = GameScript::new(r#"return function()
            local root=engine.spawn_block({position={0,0,0},color={0,0,0}})
            engine.spawn_block({parent=root,position={0,0,0},color={0,0,0}})
            local other=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local dispose
            other.subscribe("click",function()
                if dispose then dispose(); dispose=nil
                else dispose=root.subscribe("click",function() root.set_color({1,0,0}) end) end
            end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        assert!(!script.has_click_handler("block-2"));
        assert!(!script.has_click_handler("block-2"));
        click(&mut script,"block-3").unwrap();
        assert!(script.has_click_handler("block-2"));
        assert_eq!(click(&mut script,"block-2").unwrap().len(),1);
        click(&mut script,"block-3").unwrap();
        assert!(!script.has_click_handler("block-2"));
        assert!(!script.has_click_handler("block-2"));
        click(&mut script,"block-3").unwrap();
        assert!(script.has_click_handler("block-2"));
    }
