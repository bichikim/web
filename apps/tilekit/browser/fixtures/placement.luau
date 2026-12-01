return function()
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 0, g = 0, b = 1}})
    local Root = engine.component(function()
        local placed, set_placed = engine.create_signal(true)
        return engine.block(model, {occupied_cells = {{x = 0, y = 0, z = 0}}, on_click = function() set_placed(false) end},
            engine.block(model, {cell = {x = 2, y = 0, z = 0}, placed = placed, occupied_cells = {{x = 0, y = 0, z = 0}},
                on_spawn = function()
                    engine.mount(engine.block(model, {cell = {x = 4, y = 0, z = 0}, occupied_cells = {{x = 0, y = 0, z = 0}}, on_click = function() end}))
                end}))
    end)
    return engine.mount(Root())
end
