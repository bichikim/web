--!strict
return function()
    local colors = {
        {r = 0.25, g = 0.55, b = 1.0},
        {r = 1.0, g = 0.45, b = 0.18},
        {r = 0.3, g = 0.85, b = 0.55},
    }
    local control_model = engine.create_box_model({
        size = {x = 0.8, y = 0.8, z = 0.8}, color = colors[1],
    })
    local child_model = engine.create_box_model({
        size = {x = 1, y = 2, z = 1}, color = colors[1],
    })
    type Cell = {x: number, y: number, z: number}
    type Item = {id: number, cell: Cell}
    type ChildProps = {item: () -> Item, on_activate: (number) -> ()}

    local Control = engine.component(function(props)
        return engine.Block({
            model = control_model,
            occupied_cells = {{x = 0, y = 0, z = 0}},
            model_offset = {x = 0.5, y = 0.4, z = 0.5},
            color = props.color,
            on_click = props.on_click,
            children = props.children,
        })
    end)

    local ChildBox = engine.component(function(props: ChildProps)
        local clicks, set_clicks = engine.create_signal(0)
        local stage = engine.create_memo(function() return clicks() // 2 end)
        local _observation: {stage: number}?
        engine.create_effect(function()
            _observation = {stage = stage()}
            engine.on_cleanup(function() _observation = nil end)
        end)
        return engine.Block({
            model = child_model,
            cell = function() return props.item().cell end,
            occupied_cells = {{x = 0, y = 0, z = 0}, {x = 0, y = 1, z = 0}},
            model_offset = {x = 0.5, y = 1, z = 0.5},
            color = function() return colors[stage() % #colors + 1] end,
            on_click = function(event)
                event.stop_propagation()
                engine.batch(function()
                    set_clicks(clicks() + 1)
                    props.on_activate(props.item().id)
                end)
            end,
        })
    end)

    local Root = engine.component(function()
        local items, set_items = engine.create_signal({
            {id = 20, cell = {x = 2, y = 0, z = 0}},
            {id = 10, cell = {x = -2, y = 0, z = 0}},
        })
        local function activate(id: number)
            if id == 10 then
                set_items(function(previous)
                    local next_items, removed = {}, false
                    for index = 1, #previous do
                        if previous[index].id == 30 then removed = true
                        else next_items[#next_items + 1] = previous[index] end
                    end
                    if not removed then
                        next_items[#next_items + 1] = {id = 30, cell = {x = -3, y = 0, z = 1}}
                    end
                    return next_items
                end)
            elseif id == 20 then
                set_items(function(previous)
                    local next_items = {}
                    for index = 1, #previous do
                        local item = previous[index]
                        next_items[index] = if item.id == 20 then {
                            id = item.id, cell = {x = if item.cell.x == 2 then 3 else 2, y = 0, z = 0},
                        } else item
                    end
                    return next_items
                end)
            end
        end
        local children = engine.for_each(items,
            function(item: Item) return item.id end,
            function(item: () -> Item)
                return ChildBox({item = item, on_activate = activate})
            end)
        local clicks, set_clicks = engine.create_signal(0)
        local _observation: {clicks: number, items: {Item}}?
        engine.create_effect(function()
            _observation = {clicks = clicks(), items = engine.untrack(items)}
            engine.on_cleanup(function() _observation = nil end)
        end)
        return Control({
            color = function() return colors[clicks() % #colors + 1] end,
            on_click = function()
                set_clicks(clicks() + 1)
                set_items(function(previous)
                    local reversed = {}
                    for index = 1, #previous do
                        reversed[index] = previous[#previous - index + 1]
                    end
                    return reversed
                end)
            end,
            children = children,
        })
    end)

    return engine.mount(Root())
end
