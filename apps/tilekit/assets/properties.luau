--!strict
return function()
    local cube = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 0.25, g = 0.55, b = 1}})
    local wide = engine.create_box_model({size = {x = 2, y = 1, z = 1}, color = {r = 1, g = 0.45, b = 0.18}})
    local states = {
        {model = cube, offset = 0.5, scale = 1, rotation = 0, intensity = 1000000,
            light = {x = 2, y = 4, z = 3}, color = {r = 1, g = 1, b = 1}, camera = {x = 4, y = 3, z = 6}, fov = 45},
        {model = wide, offset = 1, scale = 1.5, rotation = 45, intensity = 3000000,
            light = {x = -2, y = 3, z = 4}, color = {r = 0.6, g = 0.8, b = 1}, camera = {x = 6, y = 4, z = 4}, fov = 60},
        {model = cube, offset = -0.5, scale = 0.5, rotation = 90, intensity = 500000,
            light = {x = 3, y = 2, z = -1}, color = {r = 1, g = 0.7, b = 0.4}, camera = {x = -4, y = 4, z = 6}, fov = 40},
    }
    local Box = engine.component(function(props)
        return engine.Block(engine.merge_props({
            occupied_cells = {{x = 0, y = 0, z = 0}},
        }, props))
    end)
    local Lamp = engine.component(function(props)
        return engine.PointLight(engine.merge_props(props, {range = 20}))
    end)
    local View = engine.component(function(props)
        return engine.Camera(engine.merge_props(props, {target = {x = 0.5, y = 0.5, z = 0.5}}))
    end)
    local Root = engine.component(function()
        local index, set_index = engine.create_signal(1)
        local function current() return states[index()] end
        return {
            Box({
                model = engine.prop(function() return current().model end),
                model_offset = engine.prop(function() return {x = current().offset, y = 0.5, z = 0.5} end),
                model_rotation = engine.prop(function() return {y = current().rotation} end),
                model_scale = engine.prop(function() return {x = current().scale, y = 1, z = 1} end),
                on_click = function() set_index(index() % #states + 1) end,
            }),
            Lamp({position = engine.prop(function() return current().light end),
                color = engine.prop(function() return current().color end),
                intensity = engine.prop(function() return current().intensity end)}),
            View({position = engine.prop(function() return current().camera end),
                fov = engine.prop(function() return current().fov end)}),
        }
    end)
    return engine.mount(Root())
end
