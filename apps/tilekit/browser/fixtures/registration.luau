return function()
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 0, g = 0, b = 1}})
    local Root = engine.component(function()
        return engine.block(model, {occupied_cells = {{x = 0, y = 0, z = 0}}, on_click = function()
            engine.on_mount(function() end)
        end})
    end)
    return engine.mount(Root())
end
