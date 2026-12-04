--!strict
return function()
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 0.4, g = 0.8, b = 1}})
    local Root = engine.component(function()
        local hit, set_hit = engine.create_signal(false)
        return {
            engine.Camera({position = {x = 0, y = 0, z = 6}, target = {x = 0, y = 0, z = 0}}),
            engine.Block({
                occupied_cells = {{x = 0, y = 0, z = 0}},
                on_click = function() set_hit(true) end,
                children = engine.Group({
                    scale = {x = 2},
                    children = engine.Mesh({
                        model = model,
                        offset = function() return {x = if hit() then 1 else 0} end,
                        rotation = {z = 45},
                    }),
                }),
            }),
        }
    end)
    return engine.mount(Root())
end
