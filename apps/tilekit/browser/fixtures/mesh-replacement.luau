--!strict
return function()
    local model = engine.create_box_model({size = {x = 0.8, y = 0.8, z = 0.8}, color = {r = 0.3, g = 0.6, b = 1}})
    local Root = engine.component(function()
        local placed, set_placed = engine.create_signal(true)
        local restore, set_restore = engine.create_signal(false)
        local clicks, set_clicks = engine.create_signal(0)
        return {
            engine.Block({
                model = model,
                occupied_cells = {{x = 0, y = 0, z = 0}},
                on_click = function()
                    set_clicks(clicks() + 1)
                    set_placed(false)
                    set_restore(true)
                end,
            }),
            engine.Block({
                cell = {x = 2, y = 0, z = 0},
                placed = placed,
                occupied_cells = {{x = 0, y = 0, z = 0}},
                children = engine.Group({
                    children = engine.Mesh({
                        model = model,
                        offset = function() return {x = 0.5 + clicks()} end,
                    }),
                }),
            }),
            engine.Block({
                model = model,
                cell = {x = -2, y = 0, z = 0},
                placed = restore,
                occupied_cells = {{x = 0, y = 0, z = 0}},
                on_spawn = function() set_placed(true) end,
            }),
        }
    end)
    return engine.mount(Root())
end
