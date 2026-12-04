--!strict
return function()
    local footprint = {{x = 0, y = 0, z = 0}}
    local model = engine.create_box_model({
        size = {x = 0.8, y = 0.8, z = 0.8},
        color = {r = 0.25, g = 0.55, b = 1},
    })
    local offset = {x = 0.5, y = 0.4, z = 0.5}
    local read_preview: (() -> string)?

    local function wall(x: number)
        return engine.Block({
            model = model, occupied_cells = footprint, model_offset = offset,
            cell = {x = x, y = 0, z = 0}, color = {r = 0.45, g = 0.45, b = 0.45},
        })
    end

    local Root = engine.component(function()
        local position, set_position = engine.create_signal(0)
        local replaced, set_replaced = engine.create_signal(false)
        local previous, direction = 0, 1
        local blocked, mounts, cleanups = 0, 0, 0
        local retained_mounts, retained_cleanups = 0, 0
        local cell_calculations, reported_calculations = 0, 0
        local read_clicks = function() return 0 end

        local function keys()
            if not replaced() then return {"유지", "교체 전"} end
            return {if position() == 2 then "후보" else "유지", "교체 후"}
        end

        local rows = engine.for_each(keys, function(key) return key end, function(value)
            local key = value()
            engine.on_mount(function()
                mounts += 1
                if key == "유지" then retained_mounts += 1 end
                engine.on_cleanup(function()
                    cleanups += 1
                    if key == "유지" then retained_cleanups += 1 end
                end)
            end)

            local cell, color, click
            if key == "유지" then
                local clicks, set_clicks = engine.create_signal(0)
                read_clicks = clicks
                cell = function()
                    cell_calculations += 1
                    return {x = -position(), y = 1, z = 2}
                end
                color = function()
                    return if clicks() % 2 == 0
                        then {r = 1, g = 0.5, b = 0.2}
                        else {r = 0.7, g = 0.35, b = 1}
                end
                click = function() set_clicks(clicks() + 1) end
            else
                cell = {x = if key == "교체 전" then 2 elseif key == "교체 후" then 3 else 5, y = 1, z = 2}
                color = if key == "교체 전"
                    then {r = 1, g = 0.8, b = 0.25}
                    else {r = 0.25, g = 0.85, b = 0.5}
            end
            return engine.Block({
                model = model, occupied_cells = footprint, model_offset = offset,
                cell = cell, color = color, on_click = click,
            })
        end)

        read_preview = function()
            local calculations = cell_calculations - reported_calculations
            reported_calculations = cell_calculations
            return "충돌 " .. blocked .. " · 유지 블록 클릭 " .. read_clicks()
                .. " · 유지 mount " .. retained_mounts .. " / cleanup " .. retained_cleanups
                .. " · 전체 mount " .. mounts .. " / cleanup " .. cleanups
                .. " · C 위치 계산 +" .. calculations .. " (누적 " .. cell_calculations .. ")"
        end

        return {
            engine.Block({
                cell = {x = 0, y = -1, z = 0}, occupied_cells = footprint,
                on_blocked = function()
                    blocked += 1
                    set_position(previous)
                    direction = -direction
                end,
                children = {
                    engine.Block({
                        model = model, occupied_cells = footprint, model_offset = offset,
                        cell = function() return {x = position(), y = 1, z = 0} end,
                        on_click = function()
                            previous = position()
                            local next = previous + direction
                            set_position(next)
                            if next == 2 then set_replaced(true) end
                        end,
                    }),
                    rows,
                },
            }),
            wall(-1),
            wall(2),
            engine.Camera({
                position = {x = 4, y = 6, z = 8},
                target = {x = 0.5, y = 0, z = 1},
            }),
        }
    end)

    local unmount = engine.mount(Root())
    return unmount, function() return if read_preview then read_preview() else "" end
end
