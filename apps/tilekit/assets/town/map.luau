--!strict
local shared = require("./shared")
local vec, color, voxel, cells = shared.vec, shared.color, shared.voxel, shared.cells
local single = shared.single
local Block, Mesh, CellZone = engine.Block, engine.Mesh, engine.CellZone

return function()
    local medium_distance, distant_distance = 19, 30
    local tree_models = {
        {model = voxel("tree"), range = {max = medium_distance}},
        {model = voxel("tree-medium"), range = {min = medium_distance, max = distant_distance}},
        {model = voxel("tree-distant"), range = {min = distant_distance, max = 48}},
    }
    -- Wind is in world space.
    local wind = vec(1, 0, 0.65)
    local grass_base, grass_tip = voxel("grass-base"), voxel("grass-tip")

    local function tree(x, z, yaw)
        local variants = {}
        local offset, rotation = vec(0.5, 0, 0.5), vec(0, yaw, 0)
        local strength = 2.4 + ((x * 3 + z) % 5) * 0.27
        local gust = {mode = "pulse", rotation_space = "parent",
            rotation = vec(wind.z * strength, 0, -wind.x * strength), period = 3.4,
            phase = ((x * wind.x + z * wind.z) * -0.065) % 1}
        for index, variant in tree_models do
            variants[index] = Mesh({model = variant.model, offset = offset,
                rotation = rotation, render_range = variant.range, motion = gust})
        end
        return Block({cell = vec(x, 0, z), occupied_cells = single, children = variants})
    end

    local function grass_field(x, z)
        local foliage = {}
        local occupied, actors = {}, {}
        local grass_cells, tips = {}, {}
        local rise = {mode = "once", period = 0.54}
        for dz = 0, 1 do
            for dx = 0, 2 do
                local index = dz * 3 + dx + 1
                grass_cells[index] = vec(x + dx, 0, z + dz)
                local pressed, set_pressed = engine.create_signal(nil)
                foliage[index] = set_pressed
                local bend = {mode = "once", rotation = vec(17, 0, if dx % 2 == 0 then 16 else -16), period = 0.18}
                tips[index] = Mesh({model = grass_tip, offset = vec(dx + 0.5, 0.11, dz + 0.5),
                    motion = function()
                        local pressure = pressed()
                        return if pressure == nil then nil elseif pressure then bend else rise
                    end})
            end
        end
        local function update(mover, index)
            local previous = actors[mover]
            if previous == index then return end
            actors[mover] = index
            if previous then
                local remaining = occupied[previous] - 1
                occupied[previous] = remaining
                if remaining == 0 then foliage[previous](false) end
            end
            if index then
                local count = (occupied[index] or 0) + 1
                occupied[index] = count
                if count == 1 then foliage[index](true) end
            end
        end
        return {
            engine.CellZone({cells = grass_cells,
                on_arrive = function(event)
                    local cell = event.to_cell
                    update(event.mover, (cell.z - z) * 3 + cell.x - x + 1)
                end,
                on_exit = function(event) update(event.mover, nil) end}),
            Block({cell = vec(x, 0, z), occupied_size = vec(3, 1, 2), collidable = false,
                model = grass_base, model_offset = vec(1.5, 0, 1), children = tips}),
        }
    end

    local chunk_size, rows = 16, 5
    local world_depth = rows * chunk_size
    local stream_margin = 13
    local seed = 731
    local function roll(x, z, salt, range)
        local mixed = (x * 1619 + z * 31337 + (seed + salt) * 6971) % 65521
        return (mixed * mixed + mixed * 1049) % 65521 % range
    end
    local function chunk_coord(cell) return (cell - 1) // chunk_size end
    local function chunk_id(column, row) return column .. "/" .. row end
    local chunks, reserved = {}, {}
    local map_grass, map_water, map_road, map_bridge, map_building, map_hill = 0, 1, 2, 3, 4, 5
    local function add_static(x, z, build, width, depth, map_tile)
        local id = chunk_id(chunk_coord(x), chunk_coord(z))
        local contents = chunks[id] or {}
        contents[#contents + 1] = build
        chunks[id] = contents
        for row = z, z + (depth or 1) - 1 do
            local cells = reserved[row] or {}
            for column = x, x + (width or 1) - 1 do cells[column] = map_tile or true end
            reserved[row] = cells
        end
    end

    local function surface(top, side, edge)
        return {color = top, side_color = side, edge_color = edge}
    end
    local function water(top, shore)
        return {color = top, shore_color = shore}
    end
    local sea = water(color(0.29, 0.56, 0.63), color(0.48, 0.68, 0.64))
    local shallows = water(color(0.40, 0.65, 0.64), color(0.62, 0.73, 0.62))
    local stream = water(color(0.28, 0.54, 0.56), color(0.52, 0.65, 0.53))
    local stream_deep = water(color(0.25, 0.49, 0.53), stream.shore_color)
    local mud = surface(color(0.52, 0.53, 0.35), color(0.42, 0.40, 0.27))
    local wet_sand = surface(color(0.70, 0.61, 0.43), color(0.57, 0.48, 0.32))
    local sand = surface(color(0.83, 0.75, 0.55))
    local dune = surface(color(0.62, 0.67, 0.43))
    local road = {color = color(0.75, 0.62, 0.42), width = 0.875}

    local function ease(value)
        local t = math.clamp(value, 0, 1)
        return t * t * (3 - 2 * t)
    end

    local coast_edges = {}
    for z = 1, world_depth do
        local headland = ease((z - 19) / 6)
        local cove = math.sin((z - 14) * 0.39) * (1 - headland)
        local beach = math.max(0, math.sin((z - 40) * 0.08)) * headland * 2.65
        coast_edges[z] = math.floor(31.25 + 62 * headland + cove * 1.3 + beach)
    end

    local bridge_cells, crossings = {}, {}
    local stream_rows, stream_banks, currents = {}, {}, {}
    local creek_sections = {}
    local function creek_center(x)
        return 28 + 7.2 * ease((x - 11) / 9)
            + ease((x - 12) / 10) * (math.sin((x + seed) * 0.27) * 1.4 + math.sin(x * 0.13) * 0.65)
            + 1.15 * ease((x - 16) / 2) * (1 - ease((x - 18) / 4))
    end
    for x = 7, 72 do
        local center = creek_center(x)
        local width = 1.02 + ease((x - 12) / 16) * (0.55 + math.sin(x * 0.17) * 0.42)
            + 1.10 * ease((x - 48) / 8) * (1 - ease((x - 66) / 6))
        width *= (0.67 + 0.33 * ease((x - 7) / 3)) * (1 - 0.4 * ease((x - 68) / 4))
        local first, last = math.ceil(center - width - 0.5), math.floor(center + width - 0.5)
        local upstream = creek_sections[x - 1]
        if upstream then
            upstream.last = math.max(upstream.last, first)
            last = math.max(last, upstream.first)
        end
        creek_sections[x] = {center = center, width = width, first = first, last = last}
    end
    for x = 7, 72 do
        local section = creek_sections[x]
        local center, width, first, last = section.center, section.width, section.first, section.last
        for z = first, last do
            local row = stream_rows[z] or {}
            row[x] = if math.abs(z + 0.5 - center) < width * 0.52 then stream_deep else stream
            stream_rows[z] = row
            for bank_z = z - 1, z + 1 do
                local bank = stream_banks[bank_z] or {}
                bank[x] = true
                if bank_z == z then bank[x - 1], bank[x + 1] = true, true end
                stream_banks[bank_z] = bank
            end
        end
        if x % 5 == 3 and first < last then
            local z = math.floor(center)
            local id = chunk_id(chunk_coord(x), chunk_coord(z))
            local glints = currents[id] or {}
            if #glints < 2 then glints[#glints + 1] = {x = x, z = z, slope = creek_center(x + 1) - center} end
            currents[id] = glints
        end
    end
    local paths = {}
    local function add_route(points)
        for index = 2, #points do
            local a, b = points[index - 1], points[index]
            local crossing = a[1] == b[1] and creek_sections[a[1]] or nil
            for z = math.min(a[2], b[2]), math.max(a[2], b[2]) do
                local line = paths[z] or {}
                for x = math.min(a[1], b[1]), math.max(a[1], b[1]) do line[x] = true end
                paths[z] = line
                if crossing and z >= crossing.first and z <= crossing.last then crossings[a[1]] = crossing end
            end
        end
    end
    local main_street, orchard_lane, heath_road, forest_road = 7, 18, 25, 40
    local creek_crossing, forest_gate, eastern_road = 11, 13, 86
    local function on_road(x, z)
        local plot = reserved[z]
        if plot and plot[x] == map_building then return false end
        local line = paths[z]
        return z == main_street and x <= 0 or line ~= nil and line[x] == true
    end
    for _, route in {
        {{-chunk_size * 3, main_street}, {29, main_street}, {29, chunk_size}, {28, chunk_size},
            {28, heath_road}, {eastern_road, heath_road}},
        {{4, main_street}, {4, orchard_lane}, {creek_crossing, orchard_lane}, {creek_crossing, chunk_size * 2},
            {forest_gate, chunk_size * 2}, {forest_gate, forest_road}, {eastern_road, forest_road}},
        {{64, heath_road}, {64, 50}, {74, 50}, {74, 56}, {eastern_road, 56}},
        {{eastern_road, heath_road}, {eastern_road, world_depth - 9}},
        {{forest_gate, forest_road}, {6, forest_road}, {6, world_depth - 8}},
        {{6, orchard_lane}, {6, forest_road}},
        {{6, 55}, {22, 55}, {22, world_depth - 11}, {6, world_depth - 11}},
    } do add_route(route) end

    local function shades(r, g, b, red, green, blue)
        return {surface(color(r, g, b)), surface(color(red, green, blue))}
    end
    local village = shades(0.60, 0.69, 0.43, 0.63, 0.71, 0.46)
    local pasture = shades(0.58, 0.66, 0.43, 0.62, 0.69, 0.46)
    local field_grass = shades(0.53, 0.64, 0.43, 0.57, 0.67, 0.46)
    local forest = shades(0.47, 0.59, 0.38, 0.51, 0.63, 0.41)
    local marsh = shades(0.41, 0.56, 0.43, 0.47, 0.60, 0.46)
    local heather = shades(0.55, 0.61, 0.43, 0.59, 0.64, 0.46)
    local plateau = shades(0.72, 0.62, 0.45, 0.64, 0.66, 0.43)
    local hillside = surface(color(0.67, 0.55, 0.37), color(0.49, 0.38, 0.25), color(0.74, 0.63, 0.44))
    local ridge = surface(color(0.72, 0.68, 0.52), color(0.52, 0.44, 0.32), color(0.78, 0.73, 0.56))
    local terraces, heights = {}, {}
    local function raise_hill(x, z, width, depth, layers)
        for level = 1, layers do
            local shift = level - 1
            local tile = {x = x + shift * 2, z = z + shift * 2,
                width = width - shift * 3, depth = depth - shift * 3, level = level}
            terraces[#terraces + 1] = tile
            for row_z = tile.z, tile.z + tile.depth - 1 do
                local row = heights[row_z] or {}
                for column = tile.x, tile.x + tile.width - 1 do row[column] = level end
                heights[row_z] = row
            end
        end
    end
    raise_hill(11, 59, 8, 9, 3)
    raise_hill(25, world_depth - 7, 6, 6, 2)

    local function terrain_surface(x, z)
        local edge = coast_edges[z] or (if z < 1 then 32 else 93)
        if x > edge then return 3, if x <= edge + 2 then shallows else sea end
        local river = stream_rows[z]
        if river and river[x] then return 4, river[x] end
        local bank = stream_banks[z]
        local layer = heights[z]
        local level = layer and layer[x]
        if level then return 5 + level * 5, if level > 1 then ridge else hillside end

        local patch = (x + z // 3) // 4 + (z - x // 4) // 3
        local verge = (z // 3 * 5) % 7
        local palette = if x >= 81 then nil
            elseif z >= 49 and z <= world_depth and x >= 1 and x <= 32 then plateau
            elseif z >= 33 and z <= world_depth and x >= 47 + verge and x < 81 then marsh
            elseif z >= 31 and z <= world_depth and x >= 28 and x < 81 then forest
            elseif z >= 1 and z <= 24 and x >= 1 then village
            elseif x < -12 or z > world_depth or z < 1 then (if (x // 9 + z // 11) % 5 < 2 then heather else pasture)
            else field_grass
        local ground = if bank and bank[x] then mud
            elseif x == edge then wet_sand
            elseif x >= edge - 2 then sand
            elseif palette then palette[if patch % 5 < 2 then 2 else 1]
            else dune
        return 5, ground, if on_road(x, z) then road else nil
    end

    local function dry_runs(x, z)
        local edge = coast_edges[z] or (if z < 1 then 32 else 93)
        local right = math.min(x + chunk_size, edge + 1)
        if right <= x then return {} end
        local river = stream_rows[z]
        if river == nil then return {x, right} end
        local runs, start = {}, x
        for cell_x = x, right - 1 do
            local crossing = bridge_cells[cell_x]
            if river[cell_x] and not (crossing and z >= crossing.first and z <= crossing.last) then
                if start < cell_x then
                    runs[#runs + 1] = start
                    runs[#runs + 1] = cell_x
                end
                start = cell_x + 1
            end
        end
        if start < right then
            runs[#runs + 1] = start
            runs[#runs + 1] = right
        end
        return runs
    end

    local function floor_regions(x, z)
        local regions, active = {}, {}
        for row = z, z + chunk_size - 1 do
            local runs = dry_runs(x, row)
            local next_active = {}
            for index = 1, #runs, 2 do
                local left, right = runs[index], runs[index + 1]
                local key = (left - x) * (chunk_size + 1) + right - x
                local region = active[key]
                if region then
                    region.size.z += 1
                else
                    region = {offset = vec(left - x, 0, row - z), size = vec(right - left, 1, 1)}
                    regions[#regions + 1] = region
                end
                next_active[key] = region
            end
            active = next_active
        end
        return regions
    end

    local current_model = voxel("creek-current")

    local function terrain_details(x, z, id)
        local meshes = {}
        for _, current in currents[id] or {} do
            local speed = vec(0.40, 0, math.clamp(current.slope * 0.40, -0.32, 0.32))
            meshes[#meshes + 1] = Mesh({model = current_model,
                offset = vec(current.x - x + 0.28, 0.805, current.z - z + 0.48 - speed.z / 2),
                rotation = vec(0, -math.deg(math.atan(current.slope)), 0), render_range = {max = 28},
                motion = {mode = "repeat", offset = speed, period = 1.7, phase = (current.x % 7) / 7}})
        end
        return meshes
    end

    local green, tips = color(0.35, 0.48, 0.23), color(0.51, 0.62, 0.30)
    local straw, gray, moss = color(0.53, 0.38, 0.23), color(0.53, 0.56, 0.50), color(0.49, 0.55, 0.34)
    local grass = {
        {-0.22, 0, -0.12, -0.15, 0.21, -0.05, green},
        {-0.26, 0.19, -0.12, -0.16, 0.28, -0.05, tips},
        {-0.07, 0, 0.11, 0.01, 0.32, 0.18, green},
        {0.04, 0, -0.16, 0.10, 0.20, -0.09, green},
        {0.17, 0, 0.01, 0.23, 0.25, 0.08, tips},
    }
    local reeds = {
        {-0.23, 0, -0.06, -0.17, 0.54, 0.01, green},
        {-0.25, 0.53, -0.08, -0.15, 0.69, 0.03, straw},
        {0.11, 0, 0.12, 0.17, 0.64, 0.18, green},
        {0.09, 0.63, 0.10, 0.19, 0.80, 0.20, straw},
        {0.16, 0, -0.16, 0.23, 0.31, -0.09, tips},
        {-0.06, 0, 0.10, 0.01, 0.26, 0.17, tips},
    }
    local stones = {
        {-0.24, 0, -0.18, 0.05, 0.12, 0.11, gray},
        {-0.19, 0.12, -0.13, -0.01, 0.20, 0.08, moss},
        {0.11, 0, 0.08, 0.25, 0.09, 0.22, gray},
    }

    local function terrain_decorations(x, z)
        local boxes, count = {}, 0
        for index = 0, 11 do
            local col, row = (index * 7) % 4, (index * 7) // 4 % 4
            local variant = roll(x + col * 4, z + row * 4, 23, 97)
            local dx, dz = col * 4 + variant % 4, row * 4 + (variant // 5) % 4
            local world_x, world_z = x + dx, z + dz
            local occupied = reserved[world_z]
            if not on_road(world_x, world_z) and not (occupied and occupied[world_x]) then
                local height, ground = terrain_surface(world_x, world_z)
                if height == 5 then
                    local is_wet = ground == marsh[1] or ground == marsh[2] or ground == mud
                    local parts = if variant % 6 == 0 or count == 2 or ground == wet_sand then stones
                        elseif is_wet then reeds else grass
                    local scale = 0.72 + variant % 5 * 0.115
                    local center_x, center_z = dx + 0.40 + (variant % 3) * 0.10, dz + 0.48
                    local turn = variant % 2 == 1
                    for _, part in parts do
                        boxes[#boxes + 1] = {
                            min = vec(center_x + (if turn then part[3] else part[1]) * scale,
                                height + part[2] * scale * 5, center_z + (if turn then part[1] else part[3]) * scale),
                            max = vec(center_x + (if turn then part[6] else part[4]) * scale,
                                height + part[5] * scale * 5, center_z + (if turn then part[4] else part[6]) * scale),
                            color = part[7],
                        }
                    end
                    count += 1
                    if count == 6 then break end
                end
            end
        end
        -- Scatter plants along the stream bank.
        if z <= 41 and z + chunk_size > 25 and x <= 72 and x + chunk_size > 7 then
            for dx = 1, chunk_size - 1, 5 do
                local world_x = x + dx
                local section = creek_sections[world_x]
                if section then
                    local bank_z = if world_x % 2 == 0 then section.first - 1 else section.last + 1
                    local dz = bank_z - z
                    local occupied = reserved[bank_z]
                    if dz >= 0 and dz < chunk_size and not on_road(world_x, bank_z)
                        and not (occupied and occupied[world_x]) then
                        for blade = 0, 2 do
                            local px = dx + 0.17 + blade * 0.18
                            local pz = dz + 0.28 + (blade % 2) * 0.24
                            boxes[#boxes + 1] = {min = vec(px, 5, pz),
                                max = vec(px + 0.08, 7.15 + blade * 0.47, pz + 0.08),
                                color = if blade == 1 then straw else green}
                        end
                    end
                end
            end
        end
        return boxes
    end

    local function terrain_chunk(x, z, id)
        local origin = vec(x, -1, z)
        local model = engine.create_terrain_model({origin = origin, size = chunk_size,
            sample = terrain_surface, decorations = terrain_decorations(x, z)})
        local regions = floor_regions(x, z)
        local solid = #regions > 0
        local whole = #regions == 1 and regions[1].size.x == chunk_size and regions[1].size.z == chunk_size
        local contents = {Block({cell = origin, model = model, model_scale = vec(1, 0.2, 1),
            children = terrain_details(x, z, id),
            occupied_size = if whole then regions[1].size else nil,
            occupied_regions = if solid and not whole then regions else nil,
            occupied_cells = if solid then nil else single, collidable = solid})}
        local end_x, bottom = x + chunk_size, z + chunk_size
        for _, tile in terraces do
            local left, top = math.max(x, tile.x), math.max(z, tile.z)
            local right, end_z = math.min(end_x, tile.x + tile.width), math.min(bottom, tile.z + tile.depth)
            if left < right and top < end_z then
                contents[#contents + 1] = Block({cell = vec(left, tile.level - 1, top),
                    occupied_size = vec(right - left, 1, end_z - top)})
            end
        end
        return contents
    end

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
    local room_start = room_doors.up.start
    local cave_end, cave_entry = vec(8, 0, 0), vec(7, 0, 0)
    local cave_exit = vec(9, 0, 0)
    local enter_from = {[0] = "up", [90] = "left", [-90] = "right", [180] = "down"}
    local function building(name, kind, description, x, z, road_z)
        local depth = if kind == "tower" then 3 else 2
        local turn = if kind == "rest" then 90 elseif kind == "shed" then -90 elseif road_z < z then 180 else 0
        local sideways = math.abs(turn) == 90
        local width, length = if sideways then depth else 3, if sideways then 3 else depth
        local model = house_model(kind, depth)
        local offset = vec(if turn == 180 then 3 elseif turn == -90 then depth else 0, 0,
            if turn == 180 then depth elseif turn == 90 then 3 else 0)
        add_static(x, z, function()
            return Block({cell = vec(x, 0, z), occupied_size = vec(width, 1, length), model = model,
                model_rotation = vec(0, turn, 0), model_offset = offset})
        end, width, length, map_building)
        local door_x = x + (if turn == 90 then depth elseif turn == -90 then -1 else 1)
        local door_z = z + (if sideways then 1 elseif turn == 180 then -1 else depth)
        local lane = door_x + (if turn == 90 then 1 elseif turn == -90 then -1 else 0)
        local junction = lane
        for dx = 0, chunk_size do
            if on_road(lane - dx, road_z) then junction = lane - dx break end
            if on_road(lane + dx, road_z) then junction = lane + dx break end
        end
        add_route({{door_x, door_z}, {lane, door_z}, {lane, road_z}, {junction, road_z}})
        return {name = name, kind = kind, description = description, door = vec(door_x, 0, door_z), enter = enter_from[turn]}
    end
    local town_spacing = 6
    local lighthouse_story = "등대지기는 비가 내린 다음 날에 바다가 가장 멀리 보인다고 해요."
    local places = {
        {"바람 연구소", "study", "버드나루의 바람과 물길을 기록하는 곳이에요.", 2, main_street - 4, main_street},
        {"갈대상회", "shop", "들판과 동굴에 가져갈 물건을 팔아요.", 2 + town_spacing, main_street - 5, main_street},
        {"나루 쉼터", "rest", "창가에 앉으면 물가에서 불어오는 바람이 느껴져요.", 4 + town_spacing, main_street + 1, main_street},
        {"보리 창고", "shed", "자루마다 수확한 밭의 이름이 적혀 있어요.", 4 + 3 * town_spacing, main_street - 4, main_street},
        {"과수원지기 집", "home", "창가에 올해 첫 열매를 그린 그림이 걸려 있어요.", 2, orchard_lane + 1, orchard_lane},
        {"바람곶 안내소", "study", "해가 지면 북쪽 등대 불빛이 먼저 켜진대요.", chunk_size + 8, orchard_lane - 1, heath_road},
        {"들길 보급소", "shed", "개울 다리를 건넌 여행자들이 식량을 나눠 두는 곳이에요.", creek_crossing - 2, forest_road - 6, forest_road},
        {"솔바람 산장", "rest", "길을 잃으면 개울 소리를 따라 서쪽으로 가세요.", 2 * chunk_size + 5, forest_road + 2, forest_road},
        {"황토 관측소", "study", "고원에선 비구름이 어디로 가는지 먼저 보여요.", chunk_size + 8, world_depth - chunk_size, world_depth - 11},
        {"갈대 습지 초소", "home", "갈대 사이 데크에서 해가 떠오르는 걸 볼 수 있어요.", eastern_road - 10, 54, 56},
        {"바람곶 등대", "tower", lighthouse_story, 29, 19, heath_road},
        {"긴해안 등대", "tower", lighthouse_story, eastern_road + 2, world_depth - 12, world_depth - 9},
    }
    for index, lot in places do places[index] = building(table.unpack(lot)) end
    local observatory, shop = places[1], places[2]

    for index, name in {"목초지 쉼터", "서쪽 헛간", "바람길 오두막"} do
        local x = -index * 13 + roll(index, main_street, 11, 3)
        local side = if index % 2 == 0 then 1 else -1
        local z = main_street + side * (3 + roll(x, main_street, 13, 3)) - 1
        places[#places + 1] = building(name, "home", "들판에서 일하는 사람들이 잠깐 쉬어 가는 곳이에요.", x, z, main_street)
    end

    local cave_mouth = voxel("cave-mouth")
    local cave = {name = "울림굴", door = vec(18, 0, 32), other_door = vec(38, 0, 38)}
    for _, mouth in {{17, 31}, {37, 37}} do
        add_static(mouth[1], mouth[2], function()
            return Block({cell = vec(mouth[1], 0, mouth[2]), occupied_size = vec(3, 1, 1),
                model = cave_mouth, model_offset = vec(1.5, 0, 0.5)})
        end, 3, 1, map_building)
    end
    add_route({{6, heath_road}, {16, heath_road}, {16, 33}, {cave.door.x, 33}, {cave.door.x, cave.door.z}})
    add_route({{cave.other_door.x, cave.other_door.z}, {cave.other_door.x, forest_road}})

    for x, span in crossings do
        local depth = span.last - span.first + 1
        bridge_cells[x] = span
        local model = bridge_model(depth)
        add_static(x, span.first, function()
            return Block({cell = vec(x, 0, span.first), occupied_size = vec(1, 1, depth),
                collidable = false, model = model, model_offset = vec(0, -0.15, 0)})
        end, 1, depth, map_bridge)
    end

    local spawn_x = 6
    add_static(spawn_x, main_street + 1, function() return grass_field(spawn_x, main_street + 1) end, 3, 2)

    local function clear_plot(x, z, width, depth)
        for row = z, z + depth - 1 do
            local occupied = reserved[row]
            for col = x, x + width - 1 do
                if on_road(col, row) or occupied and occupied[col] then return false end
                local height, ground = terrain_surface(col, row)
                if height ~= 5 or ground == sand or ground == wet_sand then return false end
            end
        end
        return true
    end

    local function active_land(cell, residents_in_chunk)
        return engine.ChunkGrid({cell = cell, size = chunk_size, margin = stream_margin, origin = vec(1, 0, 1),
            build = function(chunk)
                local column, row, x, z = chunk.column, chunk.row, chunk.x, chunk.z
                local id = chunk_id(column, row)
                local contents = residents_in_chunk(id)
                for _, terrain in terrain_chunk(x, z, id) do
                    contents[#contents + 1] = terrain
                end
                for _, build in chunks[id] or {} do contents[#contents + 1] = build() end
                local variant = roll(column, row, 29, 97)
                local grass_x, grass_z = x + 8 + variant % 4, z + 9 + variant // 7 % 4
                if (column ~= 0 or row ~= 0) and variant % 3 == 0 and clear_plot(grass_x, grass_z, 3, 2) then
                    contents[#contents + 1] = grass_field(grass_x, grass_z)
                end
                for index = 0, 1 do
                    local tree_x = x + 2 + index * 8 + roll(column, row, 43 + index, 4)
                    local tree_z = z + 2 + roll(column, row, 53 + index, 6)
                    if clear_plot(tree_x - 1, tree_z - 1, 3, 3) then
                        contents[#contents + 1] = tree(tree_x, tree_z, (variant + index) % 4 * 90)
                    end
                end
                return contents
            end})
    end

    local function region_name(cell)
        if cell.x < 1 or cell.z < 1 or cell.z > world_depth then return "바깥 들판" end
        if cell.z >= 25 then
            if cell.x >= 81 then return "긴해안" end
            if cell.z >= 49 and cell.x <= 32 then return "황토 고원" end
            if cell.x >= 49 then return "갈대 습지" end
            if cell.x >= 17 then return "솔바람 숲" end
            return "남쪽 들길"
        end
        if cell.x >= 29 or (cell.x >= 15 and cell.z >= 13) then return "바람곶" end
        if cell.x >= 15 then return "보리 들판" end
        if cell.z >= 12 then return "열매 과수원" end
        return nil
    end

    local function minimap(mover, outdoors)
        local view
        return function()
            if not outdoors() then return nil end
            local cell = mover.cell()
            if view and view.player.x == cell.x and view.player.z == cell.z then return view end
            local left = math.clamp(cell.x // 8 * 8 - 4, -1000000, 999984)
            local top = math.clamp(cell.z // 8 * 8 - 4, -1000000, 999984)
            local tiles = view and view.origin.x == left and view.origin.z == top and view.tiles
            if not tiles then
                tiles = {}
                for z = top, top + 16 do
                    local row = reserved[z] or {}
                    for x = left, left + 16 do
                        local height, _, path = terrain_surface(x, z)
                        local mark = row[x]
                        tiles[#tiles + 1] = if type(mark) == "number" then mark
                            elseif height < 5 then map_water elseif height > 5 then map_hill
                            elseif path then map_road else map_grass
                    end
                end
            end
            view = {origin = vec(left, 0, top), player = cell, tiles = tiles}
            return view
        end
    end

    return {
        active_land = active_land, chunk_coord = chunk_coord, chunk_id = chunk_id,
        places = places, observatory = observatory, shop = shop,
        cave = cave, cave_mouth = cave_mouth, cave_entry = cave_entry, cave_end = cave_end, cave_exit = cave_exit,
        room_doors = room_doors, room_start = room_start, region_name = region_name, minimap = minimap,
    }
end
