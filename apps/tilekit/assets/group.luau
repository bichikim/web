--!strict
return function()
    local model = engine.create_box_model({size = {x = 0.65, y = 1, z = 0.9}, color = {r = 0.25, g = 0.65, b = 1}})
    local long_model = engine.create_box_model({size = {x = 1.9, y = 1, z = 0.9}, color = {r = 1, g = 0.57, b = 0.2}})
    local Root = engine.component(function()
        local moved, set_moved = engine.create_signal(false)
        return {
            engine.Group({
                position = function() return {x = if moved() then 2 else 0} end,
                children = {
                    engine.Block({
                        model = model,
                        model_offset = {x = 0.5, y = 0.5, z = 0.5},
                        model_rotation = function() return {y = if moved() then 90 else 0} end,
                        occupied_cells = {{x = 0, y = 0, z = 0}},
                        on_click = function() set_moved(not moved()) end,
                    }),
                    engine.Block({
                        model = long_model,
                        cell = {x = 2, y = 0, z = 0},
                        model_offset = {x = 1, y = 0.5, z = 0.5},
                        occupied_cells = {{x = 0, y = 0, z = 0}, {x = 1, y = 0, z = 0}},
                    }),
                    engine.PointLight({position = {x = 3, y = 4, z = 3}}),
                },
            }),
            engine.Group({
                scale = function() return {x = if moved() then 1.5 else 1} end,
                children = engine.Camera({position = {x = 5, y = 5, z = 7}, target = {x = 2, y = 0, z = 0.5}}),
            }),
        }
    end)
    return engine.mount(Root())
end
