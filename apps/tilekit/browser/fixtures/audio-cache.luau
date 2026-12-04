--!strict
return function()
    local model = engine.create_box_model({size = {x = 1, y = 1, z = 1}, color = {r = 1, g = 0.5, b = 0.2}})
    local Root = engine.component(function()
        local clips = {}
        for index = 1, 33 do
            clips[index] = engine.load_sound("cache-" .. index .. ".wav")
        end
        local index, set_index = engine.create_signal(1)
        return engine.Block({
            model = model,
            occupied_cells = {{x = 0, y = 0, z = 0}},
            on_click = function() set_index(index() % #clips + 1) end,
            children = engine.Sound({
                clip = function() return clips[index()] end,
                loop = true,
            }),
        })
    end)
    return engine.mount(Root())
end
