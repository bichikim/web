use super::*;

#[test]
fn keyed_data_updates_retain_component_state_callbacks_and_surviving_instances() {
    let mut script = GameScript::new(source(
        r#"
        local renders,cleaned=0,0
        local rows,set_rows=engine.create_signal({{id="a",x=2,g=0},{id="b",x=4,g=0}})
        local Child=engine.component(function(props)
            local clicks,set_clicks=engine.create_signal(0)
            engine.on_cleanup(function() cleaned+=1 end)
            return engine.block(model,{
                cell=function() return {x=props.item().x,y=0,z=0} end,
                occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=clicks()/10,g=props.item().g,b=0} end,
                on_click=function(event) event.stop_propagation() set_clicks(clicks()+1) end,
            })
        end)
        local children=engine.for_each(rows,function(row) return row.id end,function(item)
            renders+=1
            return Child({item=item})
        end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then
                set_rows({{id="b",x=4,g=0},{id="a",x=3,g=0.25}})
            else
                if cleaned~=0 then surviving_component_was_cleaned() end
                set_rows({{id="a",x=5,g=0.5},{id="c",x=3,g=0}})
            end
            if renders~=2 then mapper_reran_before_reconciliation() end
        end},children))
    "#,
    ))
    .unwrap();
    script.spawn().unwrap();
    let subscriptions = script.state.borrow().event_nodes["block-2"]
        .live
        .keys()
        .copied()
        .collect::<Vec<_>>();
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.1, 0., 0.]
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
    assert_eq!(changes.moves[0].target, "block-2");
    assert_eq!(changes.moves[0].position, Vec3::new(3., 0., 0.));
    assert_eq!(changes.colors[0].color, [0.1, 0.25, 0.]);
    assert_eq!(script.state.borrow().component_runs, 2);
    assert_eq!(script.state.borrow().list_keys, "b → a");
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.2, 0.25, 0.]
    );
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, vec!["block-3"]);
    assert_eq!(changes.spawns[0].id, "block-4");
    assert_eq!(changes.spawns[0].position, Vec3::new(3., 0., 0.));
    assert_eq!(script.state.borrow().placements["block-2"].world_cell.x, 5);
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.3, 0.5, 0.]
    );
    assert_eq!(script.state.borrow().component_runs, 3);
    assert_eq!(
        script.state.borrow().event_nodes["block-2"]
            .live
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        subscriptions
    );
    assert!(!script.has_click_handler("block-3"));
    assert_eq!(script.state.borrow().list_entries, 2);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_lists, 0);
    assert_eq!(script.state.borrow().list_entries, 0);
}

#[test]
fn indices_reorder_positions_and_callbacks_without_rerunning_the_mapper() {
    let mut script=GameScript::new(source(r#"
        local renders=0
        local rows,set_rows=engine.create_signal({"a","b"})
        local children=engine.for_each(rows,function(row) return row end,function(item,index)
            renders+=1
            return engine.block(model,{
                cell=function() return {x=index()*2,y=0,z=0} end,
                occupied_cells={{x=0,y=0,z=0}},
                on_click=function(event)
                    event.stop_propagation()
                    event.target.set_color({r=index()/10,g=0,b=0})
                end,
            })
        end)
        engine.on_cleanup(function() if renders~=2 then mapper_reran_on_reorder() end end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_rows({"b","a"}) end},children))
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.moves.len(), 2);
    assert!(changes.spawns.is_empty());
    assert!(changes.despawns.is_empty());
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
        script.state.borrow().placements["block-2"].position,
        Vec3::new(4., 0., 0.)
    );
    assert_eq!(
        click(&mut script, "block-2").unwrap().colors[0].color,
        [0.2, 0., 0.]
    );
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn removed_item_accessors_expire_and_reinserted_keys_start_fresh() {
    let mut script=GameScript::new(source(r#"
        local rows,set_rows=engine.create_signal({{id=1,x=2}})
        local old_item,old_index
        local cleaned=0
        local Child=engine.component(function(props)
            local clicks,set_clicks=engine.create_signal(0)
            engine.create_effect(function()
                local current=clicks()
                engine.on_cleanup(function() cleaned+=1 end)
            end)
            return engine.block(model,{cell={x=props.item().x,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},
                color=function() return {r=clicks()/10,g=0,b=0} end,
                on_click=function(event) event.stop_propagation() set_clicks(clicks()+1) end})
        end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            if step==1 then set_rows({})
            elseif step==2 then
                if cleaned~=2 then removed_effect_cleanup_is_wrong() end
                set_rows({{id=1,x=2}})
            else local expired=old_item() end
        end},engine.for_each(rows,function(row) return row.id end,function(item,index)
            if not old_item then old_item,old_index=item,index end
            return Child({item=item})
        end)))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-2").unwrap();
    assert_eq!(
        click(&mut script, "block-1").unwrap().despawns,
        vec!["block-2"]
    );
    assert_eq!(script.state.borrow().component_effects, 0);
    assert_eq!(script.state.borrow().list_entries, 0);
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.spawns[0].id, "block-3");
    assert_eq!(changes.spawns[0].color, [0., 0., 0.]);
    assert!(!script.has_click_handler("block-2"));
    assert_eq!(
        click(&mut script, "block-3").unwrap().colors[0].color,
        [0.1, 0., 0.]
    );
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("제거된 목록 항목")
    );
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().list_entries, 0);
}

#[test]
fn all_keys_are_validated_before_existing_entry_data_is_changed() {
    let mut script=GameScript::new(source(r#"
        local rows,set_rows=engine.create_signal({{id=1,x=2},{id=2,x=4}})
        local children=engine.for_each(rows,function(row) return row.id end,function(item)
            return engine.block(model,{cell=function() return {x=item().x,y=0,z=0} end,occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_rows({{id=1,x=10},{id=1,x=20}})
        end},children))
    "#)).unwrap();
    script.spawn().unwrap();
    let before = script.state.borrow().placements.clone();
    assert!(click(&mut script, "block-1").unwrap_err().contains("중복"));
    assert_eq!(script.state.borrow().placements, before);
    assert_eq!(script.state.borrow().list_entries, 2);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn static_data_is_snapshotted_and_keys_are_scoped_to_each_list() {
    let mut script = GameScript::new(source(
        r#"
        local original={{id=1,x=2}}
        local first=engine.for_each(original,function(row) return row.id end,function(item)
            return engine.block(model,{cell={x=item().x,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        original[1].x=99
        local second=engine.for_each({{id=1,x=4}},function(row) return row.id end,function(item)
            return engine.block(model,{cell={x=item().x,y=0,z=0},occupied_cells={{x=0,y=0,z=0}}})
        end)
        return engine.mount({first,second})
    "#,
    ))
    .unwrap();
    let blocks = script.spawn().unwrap();
    assert_eq!(blocks[0].position, Vec3::new(2., 0., 0.));
    assert_eq!(blocks[1].position, Vec3::new(4., 0., 0.));
    assert_eq!(script.state.borrow().component_lists, 2);
    assert_eq!(script.state.borrow().list_entries, 2);
}

#[test]
fn reordering_does_not_change_reverse_creation_cleanup_order() {
    let mut script=GameScript::new(source(r#"
        local trace=""
        local rows,set_rows=engine.create_signal({"a","b"})
        local Child=engine.component(function(props)
            local id=props.item()
            engine.on_cleanup(function() trace..=id end)
        end)
        engine.on_cleanup(function() if trace~="ba" then cleanup_order_changed_with_data_order() end end)
        local step=0
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            step+=1
            set_rows(if step==1 then {"b","a"} else {})
        end},engine.for_each(rows,function(row) return row end,function(item) return Child({item=item}) end)))
    "#)).unwrap();
    script.spawn().unwrap();
    click(&mut script, "block-1").unwrap();
    click(&mut script, "block-1").unwrap();
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn numeric_and_string_keys_are_distinct_and_diagnostics_accept_binary_strings() {
    let mut script=GameScript::new(source(r#"
        return engine.mount(engine.for_each({1,"1","\255"},function(row) return row end,function() end))
    "#)).unwrap();
    script.spawn().unwrap();
    assert_eq!(script.state.borrow().list_entries, 3);
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn pure_key_selectors_cannot_unmount_an_existing_tree() {
    let mut script=GameScript::new(source(r#"
        local rows,set_rows=engine.create_signal({1})
        local unmount
        unmount=engine.mount(engine.for_each(rows,function(row)
            if unmount then unmount() end
            return row
        end,function() end))
        engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function() set_rows({2}) end}))
        return unmount
    "#)).unwrap();
    script.spawn().unwrap();
    assert!(
        click(&mut script, "block-1")
            .unwrap_err()
            .contains("반응성 조회")
    );
    assert_eq!(script.state.borrow().list_entries, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().list_entries, 0);
}

#[test]
fn memo_sources_and_nested_lists_keep_independent_key_lifetimes() {
    let mut script=GameScript::new(source(r#"
        local rows,set_rows=engine.create_signal({{id=1,children={{id=1,x=2}}},{id=2,children={{id=1,x=4}}}})
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=function()
            set_rows({{id=2,children={{id=1,x=5}}}})
        end},engine.for_each(rows,function(row) return row.id end,function(item)
            local nested=engine.create_memo(function() return item().children end)
            return engine.for_each(nested,function(row) return row.id end,function(child)
                return engine.block(model,{cell=function() return {x=child().x,y=0,z=0} end,occupied_cells={{x=0,y=0,z=0}}})
            end)
        end)))
    "#)).unwrap();
    script.spawn().unwrap();
    let changes = click(&mut script, "block-1").unwrap();
    assert_eq!(changes.despawns, vec!["block-2"]);
    assert!(changes.spawns.is_empty());
    assert_eq!(script.state.borrow().placements["block-3"].world_cell.x, 5);
    assert_eq!(script.state.borrow().component_lists, 2);
    assert_eq!(script.state.borrow().list_entries, 2);
    assert_eq!(script.state.borrow().component_memos, 1);
    script.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(script.state.borrow().component_lists, 0);
    assert_eq!(script.state.borrow().list_entries, 0);
}

#[test]
fn full_list_replacements_release_old_callbacks_and_state_before_allocating_new_ones() {
    let mut script=GameScript::new(source(r#"
        local rows,set_rows=engine.create_signal({})
        local generation=0
        local function replace()
            generation+=1
            local next={}
            for x=1,15 do next[x]={id=generation*100+x,x=x} end
            set_rows(next)
        end
        replace()
        return engine.mount(engine.block(model,{occupied_cells={{x=0,y=0,z=0}},on_click=replace},
            engine.for_each(rows,function(row) return row.id end,function(item)
                local state=engine.create_signal(0)
                engine.create_effect(function() local value=state() engine.on_cleanup(function() end) end)
                return engine.block(model,{cell={x=item().x,y=0,z=0},occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
            end)))
    "#)).unwrap();
    script.spawn().unwrap();
    for _ in 0..4 {
        let changes = click(&mut script, "block-1").unwrap();
        assert_eq!(changes.spawns.len(), 15);
        assert_eq!(changes.despawns.len(), 15);
        assert_eq!(script.state.borrow().active_handlers, 16);
        assert_eq!(script.state.borrow().component_signals, 16);
        assert_eq!(script.state.borrow().component_effects, 15);
        assert_eq!(script.state.borrow().list_entries, 15);
    }
    script.shutdown().now_or_never().unwrap().unwrap();
}

#[test]
fn list_inputs_keys_and_pure_selectors_are_validated() {
    for body in [
        "engine.for_each(1,function(row) return row end,function() end)",
        "engine.for_each({},false,function() end)",
        "engine.for_each({},function(row) return row end,false)",
        "engine.mount(engine.for_each({[2]=1},function(row) return row end,function() end))",
        "engine.mount(engine.for_each({1,1},function(row) return row end,function() end))",
        "engine.mount(engine.for_each({1},function() engine.create_signal(1) return 1 end,function() end))",
    ] {
        let mut script = GameScript::new(source(body)).unwrap();
        assert!(script.spawn().is_err(), "{body}");
        script.shutdown().now_or_never().unwrap().unwrap();
    }
    for key in [
        "nil",
        "true",
        "{}",
        "0/0",
        "1/0",
        "1.5",
        "9007199254740992",
        "\"\"",
    ] {
        let mut script = GameScript::new(source(&format!(
            "return engine.mount(engine.for_each({{1}},function() return {key} end,function() end))"
        )))
        .unwrap();
        assert!(script.spawn().unwrap_err().contains("목록 키"), "{key}");
    }
}

#[test]
fn live_item_limits_and_staged_entry_cleanup_cover_nested_lists() {
    let mut allowed = GameScript::new(source(
        r#"
        local items={}
        for index=1,128 do items[index]=index end
        return engine.mount(engine.for_each(items,function(item) return item end,function() end))
    "#,
    ))
    .unwrap();
    allowed.spawn().unwrap();
    assert_eq!(allowed.state.borrow().list_entries, 128);
    allowed.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(allowed.state.borrow().list_entries, 0);

    let mut nested=GameScript::new(source(r#"
        local items={}
        for index=1,128 do items[index]=index end
        return engine.mount(engine.for_each(items,function(item) return item end,function(item)
            if item()==1 then return engine.for_each({1},function(row) return row end,function() end) end
        end))
    "#)).unwrap();
    assert!(nested.spawn().unwrap_err().contains("목록 항목 한도"));
    nested.shutdown().now_or_never().unwrap().unwrap();
    assert_eq!(nested.state.borrow().component_lists, 0);
    assert_eq!(nested.state.borrow().list_entries, 0);
}
