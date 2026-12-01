--!strict
return function()
    local model = engine.create_box_model({size = {x = 0.04, y = 0.04, z = 0.04}, color = {r = 1, g = 0.5, b = 0.2}})
    local Root = engine.component(function()
        local hit, set_hit = engine.create_signal(false)
        return {
            engine.Camera({position = {x = 0, y = 0, z = -899998}, target = {x = 0, y = 0, z = -900000}}),
            engine.Block({
                occupied_cells = {{x = 0, y = 0, z = 0}},
                on_click = function() set_hit(true) end,
                children = engine.Group({
                    rotation = {y = 90},
                    children = engine.Group({
                        position = {x = 900000},
                        children = engine.Mesh({
                            model = model,
                            offset = function() return {z = if hit() then 0.3 else 0} end,
                        }),
                    }),
                }),
            }),
        }
    end)
    return engine.mount(Root())
end
