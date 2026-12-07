--!strict
local shared = require("./shared")
local vec, color = shared.vec, shared.color

return function(green, straw)
    local wood = color(0.38, 0.24, 0.14)
    local timber = color(0.63, 0.45, 0.26)
    local foundation = color(0.46, 0.47, 0.41)
    local pane = color(0.36, 0.62, 0.68)
    local function geometry(width, depth, build)
        local boxes = {}
        build(function(x, y, z, end_x, end_y, end_z, material)
            boxes[#boxes + 1] = {min = vec(x, y, z), max = vec(end_x, end_y, end_z), color = material}
        end)
        return engine.create_terrain_model({origin = vec(0, 0, 0), size = width, depth = depth,
            sample = function() return nil end, decorations = boxes})
    end

    local function bridge_model(depth)
        return geometry(1, depth, function(box)
            for z = 0, depth * 5 - 1 do
                box(0.05, 0, z / 5, 0.95, 0.16, (z + 0.92) / 5, if z % 3 == 1 then wood else timber)
            end
            for _, x in {0.04, 0.88} do
                for z = 0, depth - 1 do box(x, 0.12, z + 0.05, x + 0.08, 0.48, z + 0.13, wood) end
                box(x, 0.39, 0, x + 0.08, 0.46, depth, timber)
            end
        end)
    end

    local facades = {
        {color(0.84, 0.70, 0.49), color(0.64, 0.28, 0.21)},
        {color(0.73, 0.79, 0.66), color(0.22, 0.42, 0.45)},
        {color(0.80, 0.65, 0.53), color(0.33, 0.48, 0.36)},
        {color(0.77, 0.71, 0.58), color(0.40, 0.36, 0.53)},
    }
    local houses = {}
    local house_colors = {study = 2, shop = 1, rest = 4, shed = 3, home = 1, tower = 2}
    local function house_model(kind, depth)
        if houses[kind] then return houses[kind] end
        local tower, shed = kind == "tower", kind == "shed"
        local eave = if tower then 2.65 elseif shed then 1.08 elseif kind == "study" then 1.58 else 1.33
        local palette = facades[house_colors[kind]]
        local wall, roof = palette[1], palette[2]
        local canopy = kind == "shop" or kind == "rest"
        local model = geometry(3, 3, function(box)
            local face = depth - 0.15
            box(0.1, 0, 0.1, 2.9, 0.14, depth, foundation)
            box(0.18, 0.14, 0.15, 2.82, eave, face, if shed then timber else wall)
            local jamb = if shed then 0.92 else 1.13
            box(jamb, 0.13, face, 3 - jamb, 1.06, depth - 0.06, wood)
            box(jamb + 0.09, 0.14, depth - 0.06, 2.91 - jamb, 0.92, depth - 0.02, roof)
            box(1.35, 0.48, depth - 0.02, 1.43, 0.54, depth, timber)
            for _, x in {0.31, 2.04} do
                box(x, 0.52, face, x + 0.65, 1.03, depth - 0.07, wood)
                box(x + 0.08, 0.60, depth - 0.07, x + 0.57, 0.95, depth - 0.03, pane)
                if kind == "home" then box(x, 0.39, face - 0.05, x + 0.65, 0.53, depth, green) end
            end
            local flat = tower or kind == "shop"
            for layer = 0, if flat then 1 else 4 do
                local taper = layer * 0.30
                local inset = if kind == "home" then layer * 0.16 else 0
                local y = eave + layer * 0.14
                box(0.02 + (if shed then 0 else taper), y, inset, 2.98 - taper, y + 0.14, depth - inset, roof)
            end
            if tower then
                box(1.02, eave + 0.28, 1.02, 1.98, eave + 0.92, 1.98, straw)
                box(0.88, eave + 0.92, 0.88, 2.12, eave + 1.08, 2.12, roof)
            elseif canopy then
                for stripe = 0, 6 do
                    local x = 0.24 + stripe * 0.36
                    box(x, 1.14, face, x + 0.36, 1.26, depth + 0.25,
                        if stripe % 2 == 0 then roof else straw)
                end
            elseif kind == "home" then
                box(2.14, eave + 0.28, 0.62, 2.43, eave + 0.88, 0.91, foundation)
            end
        end)
        houses[kind] = model
        return model
    end

    local function portal(out, start_x, start_z, door_x, door_z)
        return {out = out, start = vec(start_x, 0, start_z), cell = vec(door_x, 0, door_z)}
    end
    local room_doors = {
        up = portal("down", 4, 6, 4, 8),
        down = portal("up", 4, 1, 4, -1),
        left = portal("right", 7, 4, 9, 4),
        right = portal("left", 1, 4, -1, 4),
    }

    return {house_model = house_model, bridge_model = bridge_model, room_doors = room_doors}
end
