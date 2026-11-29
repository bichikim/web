--!strict
return function()
    local base = engine.create_box_model({size = {x = 0.96, y = 0.4, z = 0.96}, color = {r = 0.18, g = 0.48, b = 0.84}})
    local arm = engine.create_box_model({size = {x = 0.8, y = 0.3, z = 0.45}, color = {r = 1, g = 0.55, b = 0.16}})
    local cube = engine.create_box_model({size = {x = 0.42, y = 0.42, z = 0.42}, color = {r = 0.35, g = 0.9, b = 0.68}})
    local ball = engine.create_sphere_model({radius = 0.27, color = {r = 0.25, g = 0.8, b = 1}})
    local Root = engine.component(function()
        local opened, set_opened = engine.create_signal(false)
        local progress, animate_to = engine.create_tween(0)
        return engine.Block({
            occupied_cells = {{x = 0, y = 0, z = 0}},
            on_click = function()
                local next_value = not opened()
                set_opened(next_value)
                animate_to(if next_value then 1 else 0, 0.9)
            end,
            children = {
                engine.Mesh({model = base, offset = {x = 0.5, y = 0.2, z = 0.5}}),
                engine.Mesh({
                    model = arm,
                    offset = function()
                        local value = progress()
                        return {x = 0.5 + value, y = 0.65 + 0.7 * value, z = 0.5}
                    end,
                    rotation = function() return {y = 50 * progress(), z = 30 * progress()} end,
                    scale = function() return {x = 1 + 0.65 * progress(), y = 1 - 0.25 * progress()} end,
                }),
                engine.Mesh({
                    model = function() return if progress() >= 0.5 then ball else cube end,
                    offset = function() return {x = 0.5 - 0.6 * progress(), y = 1, z = 0.5} end,
                }),
            },
        })
    end)
    return engine.mount(Root())
end
