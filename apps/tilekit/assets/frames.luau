--!strict
return function()
    local colors = {{r = 0.25, g = 0.55, b = 1}, {r = 1, g = 0.45, b = 0.18}, {r = 0.3, g = 0.85, b = 0.55}}
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = colors[1]})
    local Root = engine.component(function()
        local clicks, set_clicks = engine.create_signal(0)
        local order, set_order = engine.create_signal("")
        local snapshot = engine.create_memo(function()
            return {value = clicks(), order = order()}
        end)
        engine.create_effect(function()
            local final = snapshot()
            engine.on_cleanup(function() end)
        end)
        return engine.Block({
            model = model,
            occupied_cells = {{x = 0, y = 0, z = 0}},
            model_offset = {x = 0.5, y = 0.5, z = 0.5},
            color = function() return colors[snapshot().value % #colors + 1] end,
            on_click = function(event)
                set_order(order() .. event.screen_position.x)
                set_clicks(clicks() + 1)
            end,
        })
    end)
    return engine.mount(Root())
end
