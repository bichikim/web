return function()
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 0, g = 0, b = 1}})
    local dispose
    local Body = engine.component(function()
        engine.on_mount(function() dispose() end)
        engine.on_mount(function() cancelled_hook_ran() end)
        return engine.block(model, {cell = {x = 2, y = 0, z = 0}, occupied_cells = {{x = 0, y = 0, z = 0}}})
    end)
    local Root = engine.component(function()
        local requested = false
        return engine.block(model, {occupied_cells = {{x = 0, y = 0, z = 0}}, on_click = function()
            if not requested then requested = true dispose = engine.mount(Body()) end
        end})
    end)
    return engine.mount(Root())
end
