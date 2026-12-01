--!strict
return function()
    local motor_clip = engine.load_sound("motor.wav")
    local chime_clip = engine.load_sound("chime.wav")
    local controller_model = engine.create_box_model({size = {x = 0.8, y = 0.8, z = 0.8}, color = {r = 0.2, g = 0.7, b = 0.9}})
    local motor_model = engine.create_box_model({size = {x = 1, y = 2, z = 1}, color = {r = 0.9, g = 0.5, b = 0.2}})
    local Root = engine.component(function()
        local stage, set_stage = engine.create_signal(0)
        return {
            engine.Block({
                model = controller_model,
                occupied_cells = {{x = 0, y = 0, z = 0}},
                model_offset = {x = 0.5, y = 0.4, z = 0.5},
                on_click = function(event)
                    local next_stage = (stage() + 1) % 5
                    set_stage(next_stage)
                    if next_stage == 1 then
                        engine.play_sound(chime_clip, {at = event.current_target, volume = 0.6})
                    end
                end,
            }),
            engine.Block({
                model = motor_model,
                cell = function() return {x = if stage() == 0 then 2 else 3, y = 0, z = 0} end,
                occupied_cells = {{x = 0, y = 0, z = 0}, {x = 0, y = 1, z = 0}},
                model_offset = {x = 0.5, y = 1, z = 0.5},
                placed = function() return stage() ~= 2 end,
                on_click = function(event)
                    engine.play_sound(chime_clip, {at = event.current_target, volume = 0.6})
                end,
                children = engine.Sound({
                    clip = motor_clip,
                    position = {x = 0.5, y = 1, z = 0.5},
                    loop = true,
                    playing = function() return stage() ~= 4 end,
                    volume = function() return if stage() == 0 then 0.6 else 0.4 end,
                }),
            }),
        }
    end)
    return engine.mount(Root())
end
