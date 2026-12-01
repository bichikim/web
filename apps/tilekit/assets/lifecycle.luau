--!strict
return function()
    local colors = {
        {r = 0.25, g = 0.55, b = 1.0},
        {r = 1.0, g = 0.45, b = 0.18},
        {r = 0.3, g = 0.85, b = 0.55},
    }
    local button_model = engine.create_box_model({
        size = {x = 0.8, y = 0.8, z = 0.8}, color = colors[1],
    })
    local target_model = engine.create_box_model({
        size = {x = 1, y = 2, z = 1}, color = colors[1],
    })
    local Button = engine.component(function(props)
        return engine.Block({
            model = button_model,
            cell = props.cell,
            occupied_cells = {{x = 0, y = 0, z = 0}},
            model_offset = {x = 0.5, y = 0.4, z = 0.5},
            color = props.color,
            on_click = props.on_click,
            children = props.children,
        })
    end)
    type Cell = {x: number, y: number, z: number}
    type TargetProps = {cell: Cell, placed: (boolean | (() -> boolean))?}
    local Target = engine.component(function(props: TargetProps)
        local clicks, set_clicks = engine.create_signal(0)
        local stage = engine.create_memo(function() return clicks() % #colors + 1 end)
        local observation
        engine.create_effect(function()
            observation = {stage = stage()}
            engine.on_cleanup(function() observation = nil end)
        end)
        return engine.Block({
            model = target_model,
            cell = props.cell,
            placed = props.placed,
            occupied_cells = {{x = 0, y = 0, z = 0}, {x = 0, y = 1, z = 0}},
            model_offset = {x = 0.5, y = 1, z = 0.5},
            color = function() return colors[stage()] end,
            on_click = function(event)
                event.stop_propagation()
                set_clicks(clicks() + 1)
            end,
            on_spawn = function()
                -- dev의 on_spawn 카운터로 배치·정리 횟수를 확인한다.
                engine.on_cleanup(function() end)
            end,
        })
    end)
    local Root = engine.component(function()
        local show, set_show = engine.create_signal(true)
        local placed, set_placed = engine.create_signal(true)
        return Button({
            color = function() return {r = 0.2, g = if show() then 0.8 else 0.35, b = 0.9} end,
            on_click = function() set_show(not show()) end,
            children = {
                Button({
                    cell = {x = 0, y = 0, z = 2},
                    color = function() return {r = 0.7, g = if placed() then 0.5 else 0.2, b = 0.9} end,
                    on_click = function(event)
                        event.stop_propagation()
                        set_placed(not placed())
                    end,
                }),
                engine.when(show, Target({cell = {x = -2, y = 0, z = 0}})),
                Target({cell = {x = 2, y = 0, z = 0}, placed = placed}),
            },
        })
    end)
    return engine.mount(Root())
end
