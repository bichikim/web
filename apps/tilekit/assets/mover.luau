--!strict
return function()
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end

    local function box(size, r: number, g: number, b: number)
        return engine.create_box_model({size = size, color = {r = r, g = g, b = b}})
    end

    local pawn = box(vec(0.76, 0.76, 0.76), 0.25, 0.57, 1)
    local ground = box(vec(5, 0.22, 3), 0.43, 0.47, 0.43)
    local first_marker = box(vec(0.72, 0.55, 0.72), 0.23, 0.74, 0.52)
    local second_marker = box(vec(0.72, 0.55, 0.72), 1, 0.55, 0.21)
    local floor = {}
    for z = 0, 2 do
        for x = 0, 4 do floor[#floor + 1] = vec(x, 0, z) end
    end
    local footprint = {vec(0, 0, 0)}
    local read_preview: (() -> string)?

    local Player = engine.component(function(props)
        return {
            engine.GridBody(engine.merge_props(props, {
                model = pawn, model_offset = vec(0.5, 0.38, 0.5),
            })),
            engine.FollowCamera({
                mover = engine.prop(function() return props.mover end),
                offset = vec(0.5, 5.4, 6.2), fov = 42,
            }),
        }
    end)

    local Forward = engine.component(function(props)
        return Player(engine.merge_props(props, {
            color = {r = 0.25, g = 0.57, b = 1},
        }))
    end)

    local Game = engine.component(function()
        local movers = {
            engine.create_grid_mover({cell = vec(1, 0, 1)}),
            engine.create_grid_mover({cell = vec(3, 0, 2)}),
        }
        local index, select = engine.create_signal(1)
        local function active_mover() return movers[index()] end
        read_preview = function()
            local cell = active_mover().cell()
            return "대상 " .. (if index() == 1 then "A" else "B")
                .. " · 격자 (" .. cell.x .. ", " .. cell.z .. ")"
        end
        return {
            Forward({
                mover = engine.prop(active_mover),
                on_click = function() select(3 - index()) end,
            }),
            engine.Block({model = ground, cell = vec(0, -1, 0), occupied_cells = floor,
                model_offset = vec(2.5, 0.89, 1.5)}),
            engine.Block({model = first_marker, cell = vec(0, 0, 1), occupied_cells = footprint,
                model_offset = vec(0.5, 0.275, 0.5)}),
            engine.Block({model = second_marker, cell = vec(4, 0, 2), occupied_cells = footprint,
                model_offset = vec(0.5, 0.275, 0.5)}),
        }
    end)

    local unmount = engine.mount(Game())
    return unmount, function() return if read_preview then read_preview() else "" end
end
