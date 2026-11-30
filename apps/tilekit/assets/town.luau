--!strict
return function()
    local Block, Group, Mesh, CellZone = engine.Block, engine.Group, engine.Mesh, engine.CellZone
    local field, interior = engine.default_scene, engine.create_scene()
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end
    local function color(r: number, g: number, b: number)
        return {r = r, g = g, b = b}
    end

    local function voxel(name: string)
        return engine.load_model("voxel/town/" .. name .. ".glb")
    end

    local function character(name: string)
        return {body = voxel(name), arm = voxel(name .. "-arm"), distant = voxel(name .. "-distant")}
    end

    local function cells(width: number, depth: number)
        local result = {}
        for z = 0, depth - 1 do
            for x = 0, width - 1 do result[#result + 1] = vec(x, 0, z) end
        end
        return result
    end
    local single = cells(1, 1)
    local house_cells = cells(3, 2)
    local medium_distance, distant_distance = 19, 30
    local tree_models = {
        {model = voxel("tree"), range = {max = medium_distance}},
        {model = voxel("tree-medium"), range = {min = medium_distance, max = distant_distance}},
        {model = voxel("tree-distant"), range = {min = distant_distance, max = 48}},
    }
    -- X and Z describe where the wind is blowing, independently of the model's yaw.
    local wind = vec(1, 0, 0.65)
    local player_model, leg_model, sign_model = character("player"), voxel("leg"), voxel("sign")
    local beacon = voxel("beacon")
    local grass_base, grass_tip = voxel("grass-base"), voxel("grass-tip")

    local function house(x, z, model)
        return Block({cell = vec(x, 0, z), occupied_cells = house_cells,
            model = model, model_offset = vec(1.5, 0, 1)})
    end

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
    local function chunk_coord(cell) return (cell - 1) // chunk_size end
    local function chunk_id(column, row) return column .. "/" .. row end
    local chunks, reserved = {}, {}
    local function add_static(x, z, build, width, depth)
        local id = chunk_id(chunk_coord(x), chunk_coord(z))
        local contents = chunks[id] or {}
        contents[#contents + 1] = build
        chunks[id] = contents
        for row = z, z + (depth or 1) - 1 do
            local cells = reserved[row] or {}
            for column = x, x + (width or 1) - 1 do cells[column] = true end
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

    local coast_edges = {}
    for z = 1, 24 do
        coast_edges[z] = if z >= 3 and z <= 5 or z >= 10 and z <= 11 or z >= 17 and z <= 19 then 32 else 31
    end
    local beaches = {{25, 93}, {44, 92}, {48, 93}, {53, 94}, {58, 95}, {63, 94}, {70, 93}, {75, 92}, {79, 91}}
    for index, beach in beaches do
        local next_beach = beaches[index + 1]
        for z = beach[1], (if next_beach then next_beach[1] else world_depth + 1) - 1 do
            coast_edges[z] = beach[2]
        end
    end

    local bridge = {x = 11, first = 27, last = 28}
    local function on_bridge(x, z)
        return x == bridge.x and z >= bridge.first and z <= bridge.last
    end

    -- Centerline and half-width of the spring, bends, and reed basin in world coordinates.
    local creek = {
        {7.5, 29.7, 0.55}, {8.5, 29.0, 1.0}, {10.5, 28.0, 1.15},
        {11.5, 28.0, 1.1}, {12.5, 28.35, 1.35}, {13.5, 29.7, 1.45},
        {14.5, 31.75, 1.3}, {15.5, 33.05, 1.7}, {16.5, 34.72, 1.15},
        {19.5, 35.8, 1.4}, {25.5, 34.5, 1.45}, {30.5, 36.4, 1.75},
        {34.5, 36.3, 1.15}, {38.5, 35.0, 1.3}, {43.5, 37.0, 1.65},
        {48.5, 35.7, 1.3}, {53.5, 36.9, 1.9}, {57.5, 36.3, 3.1},
        {60.5, 36.1, 2.15}, {62.5, 36.4, 0.55},
    }
    local stream_rows, stream_banks, currents = {}, {}, {}
    for index = 2, #creek do
        local a, b = creek[index - 1], creek[index]
        local slope = (b[2] - a[2]) / (b[1] - a[1])
        for x = a[1] // 1, b[1] // 1 - 1 + (if index == #creek then 1 else 0) do
            local t = (x + 0.5 - a[1]) / (b[1] - a[1])
            local center, radius = a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t
            local first, last = math.ceil(center - radius - 0.5), math.floor(center + radius - 0.5)
            for z = first, last do
                local row = stream_rows[z] or {}
                row[x] = if math.abs(z + 0.5 - center) < radius * 0.52 then stream_deep else stream
                stream_rows[z] = row
                for bank_z = z - 1, z + 1 do
                    local bank = stream_banks[bank_z] or {}
                    bank[x] = true
                    if z == bank_z then bank[x - 1], bank[x + 1] = true, true end
                    stream_banks[bank_z] = bank
                end
            end
            if x % 5 == 3 and first < last then
                local z = math.floor(center)
                local id = chunk_id(chunk_coord(x), chunk_coord(z))
                local glints = currents[id] or {}
                glints[#glints + 1] = {x = x, z = z, slope = slope}
                currents[id] = glints
            end
        end
    end
    local paths = {}
    local function add_route(points)
        for index = 2, #points do
            local a, b = points[index - 1], points[index]
            for z = math.min(a[2], b[2]), math.max(a[2], b[2]) do
                local line = paths[z] or {}
                for x = math.min(a[1], b[1]), math.max(a[1], b[1]) do line[x] = true end
                paths[z] = line
            end
        end
    end
    for _, route in {
        -- West pasture, main street, and the cape.
        {{-44, 7}, {29, 7}, {29, 16}, {28, 16}, {28, 25}, {86, 25}},
        {{3, 5}, {3, 7}}, {{9, 4}, {9, 7}}, {{13, 7}, {13, 10}, {11, 10}},
        {{25, 19}, {28, 19}}, {{28, 22}, {30, 22}},
        -- Orchard, creek bridge, and supply shed.
        {{4, 7}, {4, 18}, {11, 18}, {11, 32}, {13, 32}, {13, 40}, {86, 40}},
        {{3, 21}, {3, 18}, {4, 18}}, {{11, 18}, {14, 18}}, {{10, 36}, {13, 36}},
        {{11, 26}, {16, 26}, {16, 32}, {18, 32}},
        -- Forest, wetland cottage, and the eastern lighthouse.
        {{38, 38}, {38, 40}}, {{40, 40}, {40, 44}, {38, 44}},
        {{64, 25}, {64, 50}, {74, 50}, {74, 56}, {86, 56}},
        {{86, 25}, {86, 71}, {89, 71}},
        -- Trails through the foothills and around the terraces.
        {{13, 40}, {6, 40}, {6, 72}}, {{6, 55}, {15, 55}, {15, 56}, {22, 56}, {22, 69}, {6, 69}},
        {{22, 66}, {25, 66}}, {{22, 69}, {25, 69}, {25, 66}},
    } do add_route(route) end

    local village = {surface(color(0.60, 0.69, 0.43)), surface(color(0.63, 0.71, 0.46))}
    local pasture = {surface(color(0.58, 0.66, 0.43)), surface(color(0.62, 0.69, 0.46))}
    local field_grass = {surface(color(0.53, 0.64, 0.43)), surface(color(0.57, 0.67, 0.46))}
    local forest = {surface(color(0.47, 0.59, 0.38)), surface(color(0.51, 0.63, 0.41))}
    local marsh = {surface(color(0.41, 0.56, 0.43)), surface(color(0.47, 0.60, 0.46))}
    local heather = {surface(color(0.55, 0.61, 0.43)), surface(color(0.59, 0.64, 0.46))}
    local plateau = {surface(color(0.72, 0.62, 0.45)), surface(color(0.64, 0.66, 0.43))}
    local hillside = surface(color(0.67, 0.55, 0.37), color(0.49, 0.38, 0.25), color(0.74, 0.63, 0.44))
    local ridge = surface(color(0.72, 0.68, 0.52), color(0.52, 0.44, 0.32), color(0.78, 0.73, 0.56))
    -- Each terrace adds one solid layer on top of the previous one.
    local terraces = {
        {x = 11, z = 59, width = 8, depth = 9, level = 1},
        {x = 9, z = 61, width = 2, depth = 4, level = 1},
        {x = 13, z = 61, width = 5, depth = 6, level = 2},
        {x = 15, z = 63, width = 2, depth = 2, level = 3},
        {x = 25, z = 73, width = 6, depth = 6, level = 1},
        {x = 27, z = 74, width = 3, depth = 4, level = 2},
    }
    local heights = {}
    for _, tile in terraces do
        for z = tile.z, tile.z + tile.depth - 1 do
            local row = heights[z] or {}
            for x = tile.x, tile.x + tile.width - 1 do row[x] = tile.level end
            heights[z] = row
        end
    end

    local function terrain_surface(x, z)
        local edge = coast_edges[z]
        if edge and x > edge then return 3, if x <= edge + 2 then shallows else sea end
        local river = stream_rows[z]
        if river and river[x] then return 4, river[x] end
        local bank = stream_banks[z]
        local layer = heights[z]
        local level = layer and layer[x]
        if level then return 5 + level * 5, if level > 1 then ridge else hillside end

        local patch = (x + z // 3) // 4 + (z - x // 4) // 3
        -- Vary the wetland boundary independently of the chunk grid.
        local verge = (z // 3 * 5) % 7
        local palette = if x >= 81 and edge then nil
            elseif z >= 49 and z <= world_depth and x >= 1 and x <= 32 then plateau
            elseif z >= 33 and z <= world_depth and x >= 47 + verge and x < 81 then marsh
            elseif z >= 31 and z <= world_depth and x >= 28 and x < 81 then forest
            elseif z >= 1 and z <= 24 and x >= 1 then village
            elseif x < -12 or z > world_depth or z < 1 then (if (x // 9 + z // 11) % 5 < 2 then heather else pasture)
            else field_grass
        local ground = if bank and bank[x] then mud
            elseif x == edge then wet_sand
            elseif edge and x >= edge - 2 then sand
            elseif palette then palette[if patch % 5 < 2 then 2 else 1]
            else dune
        local line = paths[z]
        return 5, ground, if line and line[x] then road else nil
    end

    local function dry_runs(x, z)
        local edge = coast_edges[z]
        local right = if edge then math.min(x + chunk_size, edge + 1) else x + chunk_size
        if right <= x then return {} end
        local river = stream_rows[z]
        if river == nil then return {x, right} end
        local runs, start = {}, x
        for cell_x = x, right - 1 do
            if river[cell_x] and not on_bridge(cell_x, z) then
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

    local village_details = {
        [chunk_id(0, 0)] = {model = voxel("village-northwest"), depth = 16},
        [chunk_id(1, 0)] = {model = voxel("village-northeast"), depth = 16},
        [chunk_id(0, 1)] = {model = voxel("village-southwest"), depth = 8},
    }

    local bridge_model, current_model = voxel("creek"), voxel("creek-current")

    local function terrain_details(x, z, id)
        local meshes = {}
        local village_model = village_details[id]
        if village_model then
            meshes[#meshes + 1] = Mesh({model = village_model.model, offset = vec(8, 0.882, village_model.depth / 2)})
        end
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
        for index = 0, 15 do
            local col, row = (index * 7) % 4, (index * 7) // 4 % 4
            local seed = ((x + col * 4) * 31 + (z + row * 4) * 53) % 97
            local dx, dz = col * 4 + seed % 4, row * 4 + (seed // 5) % 4
            local world_x, world_z = x + dx, z + dz
            local is_village = world_x >= 1 and world_z >= 1 and world_z <= 24 and world_x < 22
            local route, occupied = paths[world_z], reserved[world_z]
            if not is_village and not (route and route[world_x]) and not (occupied and occupied[world_x]) then
                local height, ground = terrain_surface(world_x, world_z)
                if height == 5 then
                    local is_wet = ground == marsh[1] or ground == marsh[2] or ground == mud
                    local parts = if seed % 6 == 0 or count == 2 or ground == wet_sand then stones
                        elseif is_wet then reeds else grass
                    local scale = 0.72 + seed % 5 * 0.115
                    local center_x, center_z = dx + 0.40 + (seed % 3) * 0.10, dz + 0.48
                    local turn = seed % 2 == 1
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
                    if count == 8 then break end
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

    add_static(bridge.x, bridge.first, function()
        return Block({cell = vec(bridge.x, 0, bridge.first), occupied_cells = single, collidable = false,
            model = bridge_model, model_offset = vec(0.5, 0, 1), model_scale = vec(1, 1, 1.12)})
    end, 1, 2)

    local garden, workshop, harbor = voxel("garden-house"), voxel("workshop"), voxel("harbor-house")
    local room_start, room_exit = vec(4, 0, 6), vec(4, 0, 7)
    local cave_end, cave_entry = vec(8, 0, 0), vec(7, 0, 0)
    local function building(name, kind, description, model, x, z)
        add_static(x, z, function() return house(x, z, model) end, 3, 2)
        return {name = name, kind = kind, description = description, door = vec(x + 1, 0, z + 2)}
    end
    local observatory = building("바람 연구소", "study", "버드나루의 바람과 물길을 기록하는 곳이에요.", voxel("wind-station"), 2, 3)
    local shop = building("갈대상회", "shop", "들판과 동굴에 가져갈 물건을 팔아요.", voxel("reed-market"), 8, 2)
    local places = {
        observatory, shop,
        building("나루 쉼터", "rest", "창가에 앉으면 물가에서 불어오는 바람이 느껴져요.", harbor, 10, 8),
        building("보리 창고", "shed", "자루마다 수확한 밭의 이름이 적혀 있어요.", workshop, 22, 3),
        building("과수원지기 집", "home", "창가에 올해 첫 열매를 그린 그림이 걸려 있어요.", garden, 2, 19),
        building("바람곶 안내소", "study", "해가 지면 북쪽 등대 불빛이 먼저 켜진대요.", harbor, 24, 17),
        building("들길 보급소", "shed", "개울 다리를 건넌 여행자들이 식량을 나눠 두는 곳이에요.", workshop, 9, 34),
        building("솔바람 산장", "rest", "길을 잃으면 개울 소리를 따라 서쪽으로 가세요.", garden, 37, 42),
        building("황토 관측소", "study", "고원에선 비구름이 어디로 가는지 먼저 보여요.", workshop, 24, 64),
        building("갈대 습지 초소", "home", "갈대 사이 데크에서 해가 떠오르는 걸 볼 수 있어요.", harbor, 76, 54),
    }

    local cave_mouth = voxel("cave-mouth")
    local cave = {name = "울림굴", kind = "cave", door = vec(18, 0, 32),
        other_door = vec(38, 0, 38), description = "돌 틈에서 바람 소리가 들려요."}
    for _, mouth in {{17, 31}, {37, 37}} do
        add_static(mouth[1], mouth[2], function()
            return Block({cell = vec(mouth[1], 0, mouth[2]), occupied_size = vec(3, 1, 1),
                model = cave_mouth, model_offset = vec(1.5, 0, 0.5)})
        end, 3, 1)
    end
    for _, spot in {
        {1, 2, 0}, {5, 2, 90}, {12, 3, 270}, {2, 11, 0}, {5, 10, 180},
        {17, 2, 0}, {27, 4, 90},
        {17, 10, 90}, {25, 11, 180}, {28, 10, 270},
        {3, 14, 0}, {8, 14, 90},
        {3, 17, 90}, {12, 19, 90},
        {7, 22, 180}, {13, 21, 0}, {14, 23, 270},
        {17, 15, 0}, {19, 21, 90}, {26, 23, 270},
        {4, 29, 90}, {13, 31, 0}, {20, 33, 90}, {25, 36, 180},
        {31, 45, 270}, {35, 33, 90}, {39, 51, 0}, {43, 55, 180},
        {19, 50, 90}, {18, 55, 0}, {29, 58, 270}, {42, 53, 0},
        {46, 60, 90}, {11, 54, 180}, {4, 59, 270}, {15, 71, 0},
        {41, 70, 270}, {50, 59, 90}, {61, 53, 180}, {60, 73, 0},
        {69, 35, 270}, {71, 69, 90}, {79, 74, 180}, {87, 57, 0},
    } do
        add_static(spot[1], spot[2], function() return tree(spot[1], spot[2], spot[3]) end)
    end
    for _, spot in {{29, 19, "바람곶 등대"}, {88, 68, "긴해안 등대"}} do
        add_static(spot[1], spot[2], function()
            return Block({cell = vec(spot[1], 0, spot[2]), occupied_size = vec(3, 1, 3),
                model = beacon, model_offset = vec(1.5, 0, 1.5)})
        end, 3, 3)
        places[#places + 1] = {name = spot[3], kind = "tower", door = vec(spot[1] + 1, 0, spot[2] + 3),
            description = "등대지기는 비가 내린 다음 날에 바다가 가장 멀리 보인다고 해요."}
    end

    for _, spot in {{6, 8}, {22, 6}, {1, 27}, {2, 36}, {34, 37}, {52, 50}, {73, 45}, {88, 58}} do
        add_static(spot[1], spot[2], function() return grass_field(spot[1], spot[2]) end, 3, 2)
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
                if row >= 0 and row < rows and column >= 0 then return contents end

                -- The surrounding wilderness is stable when chunks are streamed back in.
                local variant = (column * 37 + row * 61) % 7
                local village_verge = column == -1 and row == 0
                local field_row = if row >= rows then row - rows else row
                if column % 2 == 0 and field_row % 2 == 0 then
                    contents[#contents + 1] = grass_field(x + 4, z + 5)
                end
                if village_verge then
                    contents[#contents + 1] = tree(x + 12, z + 11, 90)
                elseif math.abs(column) + math.abs(row) > 1 then
                    contents[#contents + 1] = tree(x + 10, z + 10, variant * 90)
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

    local nari, yeoul, danwoo = character("nari"), character("yeoul"), character("danwoo")
    local residents = {
        {cell = vec(7, 0, 7), name = "나리", model = nari,
            route = {"down", "down", "up", "up"}, pace = 0.42, pages = {
            "버드나루에 온 걸 환영해요. 이 화단은 해가 오래 드는 자리에 심었어요.",
            "동쪽 길 끝에 바다가 보여요. 여울을 만나면 오늘 바람 얘기를 한번 들어 보세요.",
        }},
        {cell = vec(10, 0, 6), name = "여울", model = yeoul,
            route = {"right", "right", "up", "left", "left", "down"}, pace = 0.39, pages = {
            "바람이 센 날에는 지붕 위 풍향계가 온종일 돌아가요.",
            "우리 집 창문은 바다 쪽을 향해 있어요. 맑은 날엔 저녁빛이 방까지 들어온답니다.",
        }},
        {cell = vec(8, 0, 10), name = "단우", model = danwoo,
            route = {"right", "down", "left", "up"}, pace = 0.48, pages = {
            "오늘은 바닷물이 얕아져서 모래톱이 조금 드러났어요.",
            "물결이 낮아지면 나무 난간 아래로 게들이 지나가요.",
        }},
        {cell = vec(21, 0, 7), name = "이삭", model = nari,
            route = {"right", "right", "left", "left"}, pace = 0.47, pages = {
            "여기선 바닷바람 덕분에 보리가 일찍 말라요.",
            "남쪽 길로 가면 바람곶 등대가 보여요.",
        }},
        {cell = vec(5, 0, 17), name = "연두", model = yeoul,
            route = {"right", "left"}, pace = 0.53, pages = {
            "나무 사이의 흙길은 걸어 다녀도 괜찮아요. 어린 싹만 조심해 주세요.",
        }},
        {cell = vec(27, 0, 21), name = "솔", model = danwoo,
            route = {"down", "up"}, pace = 0.58, pages = {
            "등대 아래에 서면 버드나루랑 들판이 한눈에 보여요.",
        }},
        {cell = vec(-5, 0, 5), name = "해솔", model = yeoul, nearby = true,
            route = {"left", "left", "down", "right", "right", "up"}, pace = 0.62, pages = {
            "서쪽 목초지예요. 흙길을 따라 동쪽으로 가면 마을 광장이 나와요.",
        }},
        {cell = vec(7, 0, 36), name = "다래", model = nari, nearby = true,
            route = {"right", "down", "down", "down", "left", "up", "up", "up"}, pace = 0.51, pages = {
            "개울을 건넜으면 보급소에 들러 보세요. 뒤뜰에서 잎이 움직이는 소리를 들을 수 있어요.",
        }},
        {cell = vec(28, 0, 42), name = "도윤", model = danwoo, nearby = true,
            route = {"down", "down", "down", "right", "up", "up", "up", "left"}, pace = 0.45, pages = {
            "솔바람 숲에서 산장으로 가려면 남쪽으로 내려갔다가 동쪽으로 가세요.",
        }},
        {cell = vec(20, 0, 61), name = "마루", model = yeoul, nearby = true,
            route = {"down", "down", "down", "right", "right", "up", "up", "up", "left", "left"}, pace = 0.57, pages = {
            "고원은 바람이 빨라요. 관측소에서 내려다보면 풀밭이 먼저 움직이는 게 보여요.",
        }},
        {cell = vec(70, 0, 51), name = "가람", model = nari, nearby = true,
            route = {"right", "right", "down", "left", "down", "left", "up", "up"}, pace = 0.53, pages = {
            "갈대가 낮은 쪽에는 물이 고여요. 초소는 동남쪽의 마른길 끝에 있어요.",
        }},
        {cell = vec(88, 0, 65), name = "연화", model = danwoo, nearby = true,
            route = {"right", "right", "right", "down", "left", "left", "left", "up"}, pace = 0.49, pages = {
            "긴해안 등대에 올라가면 바람곶에서 건너오는 불빛이 보여요.",
        }},
    }
    local resident_chunks = {}
    for _, resident in residents do
        local id = chunk_id(chunk_coord(resident.cell.x), chunk_coord(resident.cell.z))
        local entries = resident_chunks[id] or {}
        entries[#entries + 1] = resident
        resident_chunks[id] = entries
    end
    local notice = {cell = vec(6, 0, 5), name = "버드나루 안내판", pages = {
        "동쪽은 보리 들판과 바람곶, 과수원을 지나 남쪽으로 가면 들길과 황토 고원이 나옵니다.",
        "광장 위쪽의 갈대상회에서 탐험 도구를 구할 수 있어요. 바람 연구소는 서쪽 집입니다.",
    }}
    local trail_sign = {cell = vec(5, 0, 23), name = "들길 이정표", pages = {
        "북쪽은 버드나루. 남동쪽의 바위 입구는 울림굴이에요. 등불을 지참하세요.",
        "개울을 건너면 초록빛 보급함이 있어요. 길을 잃으면 수첩의 지도를 펼쳐 보세요.",
    }}
    local cave_sign = {cell = vec(17, 0, 32), name = "울림굴 안내판", pages = {
        "울림굴의 바람길은 동쪽 숲으로 이어집니다. 안쪽에 오래된 풍향판이 남아 있습니다.",
        "등불이 없으면 입구에서 돌아오세요. 갈대상회에서 등불을 구할 수 있습니다.",
    }}
    local room_floor, room_wall = voxel("room-floor"), voxel("room-backwall")
    local bookcase, cot, counter = voxel("bookcase"), voxel("room-cot"), voxel("room-counter")
    local stock = voxel("shop-stock")
    local crate, cache = voxel("supply-crate"), voxel("field-cache")
    local cave_floor, ridges, tablet = voxel("cave-floor"), voxel("cave-ridges"), voxel("cave-tablet")
    local stone_gate = voxel("cave-rock")
    local discovery_sound = engine.load_sound("chime.wav")
    local yaw = {up = 180, down = 0, left = -90, right = 90}
    local detailed, distant = {max = 17.5}, {min = 17.5, max = 27}
    local read_status

    local function avatar(mover, model, options)
        options = options or {}
        local scene = options.scene or field
        local still = {swing = 0, lift = 0}
        local gait = engine.create_memo(function()
            if mover.scene() ~= scene or not mover.moving() then return still end
            local pose, target = mover.pose(), mover.cell()
            local dx, dz = pose.x - target.x, pose.z - target.z
            local remaining = (if dx < 0 then -dx else dx) + (if dz < 0 then -dz else dz)
            local weight = 4 * remaining * (1 - remaining)
            local direction = if (target.x + target.z) % 2 == 0 then 1 else -1
            return {swing = weight * direction * 36, lift = weight * 0.025}
        end)
        local rest, neutral = vec(0.5, 0, 0.5), vec(0, 0, 0)
        local pose = mover.offset(function() return vec(0.5, gait().lift, 0.5) end)
        local function limb(mesh, pivot, length, swing)
            return Group({position = pivot,
                rotation = function() return vec(gait().swing * swing, 0, 0) end,
                children = Mesh({model = mesh, offset = vec(0, -length, 0), render_range = detailed}),
            })
        end
        return engine.GridBody({
            mover = mover, on_spawn = options.on_spawn,
            on_interact = options.on_interact, on_click = options.on_click,
            children = Group({
                position = function() return if mover.scene() == scene then pose() else rest end,
                rotation = function()
                    if mover.scene() ~= scene then return neutral end
                    local facing = if options.heading then options.heading() else mover.heading()
                    return vec(0, yaw[facing], 0)
                end,
                children = {
                    Mesh({model = model.body, render_range = detailed}),
                    limb(leg_model, vec(-0.125, 1 / 3, 0), 1 / 3, -1),
                    limb(leg_model, vec(0.125, 1 / 3, 0), 1 / 3, 1),
                    limb(model.arm, vec(-0.26, 0.60, 0), 5 / 12, 0.7),
                    limb(model.arm, vec(0.26, 0.60, 0), 5 / 12, -0.7),
                    Mesh({model = model.distant, render_range = distant}),
                },
            }),
        })
    end

    local function camera(mover, offset, target_offset, max_horizontal_fov)
        return engine.FollowCamera({mover = mover, offset = offset, target_offset = target_offset,
            fov = 39, max_horizontal_fov = max_horizontal_fov})
    end

    local function furniture(model, cell, width, depth, events)
        events = events or {}
        return Block({model = model, cell = cell, occupied_size = vec(width, 1, depth),
            model_offset = vec(width / 2, 0, depth / 2),
            on_spawn = events.on_spawn, on_interact = events.on_interact, on_click = events.on_click})
    end

    local function build_room(place, prop, visitor)
        local middle = if place.kind == "shop" or place.kind == "study" then
            {furniture(counter, vec(3, 0, 2), 2, 1),
                furniture(if place.kind == "shop" then stock else crate, vec(7, 0, 2), 1, 1)}
            elseif place.kind == "shed" then
            {furniture(crate, vec(2, 0, 2), 1, 1), furniture(crate, vec(5, 0, 2), 1, 1),
                furniture(crate, vec(6, 0, 2), 1, 1)}
            else {prop(cot, {cell = vec(1, 0, 2), name = "침상", description = "보송한 이불에서 햇볕 냄새가 나요."}, 1, 2)}
        return {
            middle,
            prop(bookcase, {cell = vec(7, 0, 1), name = "기록장", description = place.description}),
            visitor(place),
        }
    end

    local function build_cave(landmark)
        local blocked = {}
        for _, spot in {{0, 0}, {2, 0}, {4, 0}, {6, 0}, {0, 2}, {0, 5}, {8, 2}, {8, 5},
                {3, 2}, {4, 2}, {5, 2}, {3, 3}, {5, 3}, {5, 4}, {2, 5}, {7, 6}} do
            blocked[#blocked + 1] = vec(spot[1], 0, spot[2])
        end
        return {Block({cell = vec(0, 0, 0), occupied_cells = blocked, model = ridges,
            model_offset = vec(4.5, 0, 4)}), landmark}
    end

    local Town = engine.component(function()
        local conversation, set_conversation = engine.create_signal(nil)
        local menu, set_menu = engine.create_signal(nil)
        local room, set_room = engine.create_signal(nil)
        local return_cell, set_return_cell = engine.create_signal(nil)
        local coins, set_coins = engine.create_signal(12)
        local lamp, set_lamp = engine.create_signal(false)
        local map, set_map = engine.create_signal(false)
        local supplies, set_supplies = engine.create_signal(false)
        local quest, set_quest = engine.create_signal("new")
        local artifact, set_artifact = engine.create_signal(false)
        local passage_open, set_passage_open = engine.create_signal(false)
        local shop_status, set_shop_status = engine.create_signal(nil)
        local targets, patrols = {}, {}
        local feedback = ""

        local function resume_patrols()
            for _, patrol in patrols do patrol.walk() end
        end

        local mover = engine.create_grid_mover({cell = vec(6, 0, 7), heading = "right", step_seconds = 0.15,
            on_move_end = resume_patrols})
        local function outdoors() return mover.scene() == field end
        local function field_cell()
            if outdoors() then return mover.cell() end
            if room() ~= cave.name then return return_cell() end
            -- Stream toward the next surface exit as the player crosses the tunnel.
            local depth = room_start.z
            local distance = depth - mover.cell().z
            if distance < 0 then distance = 0 end
            return vec(cave.door.x + (cave.other_door.x - cave.door.x) * distance // depth, 0,
                cave.door.z + (cave.other_door.z - cave.door.z) * distance // depth)
        end

        local function door_key(cell) return cell.x .. "/" .. cell.z end
        local doors, thresholds, by_name = {}, {}, {}
        local function add_entrance(place, door, destination)
            by_name[place.name] = place
            doors[door_key(door)] = {place = place, destination = destination}
            thresholds[#thresholds + 1] = door
        end
        for _, place in places do add_entrance(place, place.door, room_start) end
        add_entrance(cave, cave.door, room_start)
        add_entrance(cave, cave.other_door, cave_entry)

        local function talking_to(name)
            local current = conversation()
            return current ~= nil and current.name == name
        end

        local function close_conversation()
            set_conversation(nil)
            resume_patrols()
        end

        local function talk(target)
            if conversation() ~= nil then return end
            feedback = ""
            set_conversation({name = target.name, pages = target.pages})
        end

        local function message(name, ...)
            talk({name = name, pages = {...}})
        end

        local function visit(entrance, door)
            if not entrance then return end
            local place = entrance.place
            if place == cave and not lamp() then
                message("울림굴", "안쪽이 너무 어두워요. 갈대상회에서 등불을 구해 오세요.")
                return
            end
            if entrance.destination == cave_entry and not passage_open() then
                message("숲 쪽 돌문", "문 안쪽에 빗장이 걸려 있어요. 개울 가까운 입구로 들어가면 열 수 있겠어요.")
                return
            end
            if mover.transfer(interior, entrance.destination) then
                set_return_cell(door)
                set_room(place.name)
                feedback = ""
            end
        end

        local function leave(destination)
            if mover.transfer(field, destination) then
                set_room(nil)
                feedback = ""
            else
                feedback = "출구가 막혀 있어요. 스페이스로 다시 시도할 수 있어요."
            end
        end

        local function exit_destination(cell)
            local place = room()
            if place == nil or cell.y ~= room_exit.y then return nil end
            if door_key(cell) == door_key(room_exit) then
                return if place == cave.name then cave.door else return_cell()
            end
            if place == cave.name and door_key(cell) == door_key(cave_end) then return cave.other_door end
            return nil
        end

        local function interaction(target, pose)
            return {
                on_spawn = function(block)
                    targets[block] = target
                    return function() targets[block] = nil end
                end,
                on_interact = function()
                    if target.on_use then target.on_use() else talk(target) end
                end,
                on_click = function(event)
                    if conversation() ~= nil or menu() ~= nil or mover.moving() then return end
                    local here, there = mover.cell(), pose()
                    local dx, dz = here.x - there.x, here.z - there.z
                    if dx * dx + dz * dz <= 1.25 * 1.25 then
                        engine.interact(event.current_target)
                    else
                        feedback = "한 칸 가까이 다가가세요."
                    end
                end,
            }
        end

        local function interactive(model, target, width, depth)
            return furniture(model, target.cell, width or 1, depth or 1,
                interaction(target, function() return target.cell end))
        end

        local function prop(model, target, width, depth)
            target.pages = {target.description}
            target.hint = target.name .. " 살펴보기"
            return interactive(model, target, width, depth)
        end

        local function recover_tablet()
            set_artifact(true)
            engine.play_sound(discovery_sound)
            message("오래된 풍향판", "돌 틈에 끼어 있던 풍향판을 챙겼어요.", "버드나루 바람 연구소에 가져가 보세요.")
        end

        local function speak_to_keeper()
            if quest() == "done" then
                message("연구원 해온", "풍향판 덕분에 겨울 바람도 미리 읽을 수 있게 됐어요. 고마워요!")
            elseif artifact() then
                set_quest("done")
                set_artifact(false)
                set_coins(coins() + 8)
                engine.play_sound(discovery_sound)
                message("연구원 해온", "풍향판을 찾으셨군요! 길을 밝혀 준 답례로 8닢을 드릴게요.")
            else
                set_quest("search")
                message("연구원 해온", "울림굴에 두고 온 풍향판을 찾아 주시겠어요?",
                    "갈대상회에서 등불을 챙기세요. 남쪽 개울 너머 바위 입구로 가면 됩니다.")
            end
        end

        local function open_shop()
            set_shop_status(nil)
            set_menu("shop")
        end

        local function visitor(place)
            local target = {cell = vec(4, 0, 3), name = "지기", pages = {place.description}}
            if place == shop then
                target.name, target.on_use = "상인 연비", open_shop
            elseif place == observatory then
                target.name, target.on_use = "연구원 해온", speak_to_keeper
            else
                target.name = if place.kind == "tower" then "등대지기" else "관리인"
            end
            return interactive(if place.kind == "tower" then danwoo.distant else yeoul.distant, target)
        end

        local function find_supplies()
            set_supplies(true)
            set_coins(coins() + 3)
            engine.play_sound(discovery_sound)
            message("들길 보급함", "여행자들이 두고 간 3닢을 챙겼어요. 고장 난 빗장은 정리해 두었어요.")
        end

        local function unlatch_passage()
            set_passage_open(true)
            feedback = "돌빗장을 열었어요. 앞으로 이 길을 오갈 수 있어요."
            engine.play_sound(discovery_sound)
        end

        local function buy_item(index)
            local owned, set_owned, price = if index == 1 then lamp else map,
                if index == 1 then set_lamp else set_map, if index == 1 then 5 else 3
            if owned() then
                set_shop_status("가방에 이미 들어 있어요.")
            elseif coins() < price then
                set_shop_status("갖고 있는 돈이 모자라요.")
            else
                set_coins(coins() - price)
                set_owned(true)
                set_shop_status("가방에 담았어요.")
                engine.play_sound(discovery_sound)
            end
        end

        local function journal_text()
            local page = menu()
            if page == "shop" then
                return "소지금 " .. coins() .. "닢\n" .. (shop_status() or "어떤 물건이 필요하세요?")
            elseif page == "bag" then
                return "소지금 " .. coins() .. "닢\n" .. (if lamp() then "등불 · 있음" else "등불 · 없음")
                    .. "\n" .. (if map() then "바람 지도 · 있음" else "바람 지도 · 없음")
                    .. (if artifact() then "\n오래된 풍향판" else "")
            elseif page == "map" then
                return if map() then "버드나루 → 남쪽 과수원 → 개울 다리 → 울림굴\n울림굴 동쪽 출구 → 솔바람 숲 → 긴해안\n"
                    .. "서쪽 집 · 바람 연구소    광장 위쪽 · 갈대상회" else "갈대상회에서 바람 지도를 구할 수 있어요."
            elseif page == "quest" then
                if quest() == "done" then return "바람의 기록 · 완료\n풍향판을 해온에게 돌려주었어요." end
                if artifact() then return "풍향판을 바람 연구소의 해온에게 가져가세요." end
                if quest() == "search" then return "울림굴에서 오래된 풍향판을 찾으세요." end
                return "바람 연구소에서 해온을 만나 보세요."
            end
            return room() or region_name(mover.cell()) or "버드나루"
        end

        local function journal_choices()
            local page = menu()
            if page == "shop" then return {"등불 · 5닢", "바람 지도 · 3닢"} end
            if page == "journal" then return {"가방", "지도", "의뢰"} end
            return {"수첩으로"}
        end

        local function journal_select(index)
            local page = menu()
            if page == "shop" then buy_item(index)
            elseif page == "journal" then set_menu(({"bag", "map", "quest"})[index])
            else set_menu("journal") end
        end

        local function close_menu()
            local page = menu()
            set_menu(if page == "shop" or page == "journal" then nil else "journal")
        end

        local function create_resident(resident)
            local patrol
            local step = 1
            local function walk()
                if not outdoors() then return end
                local player, here = mover.cell(), patrol.cell()
                local dx, dz = player.x - here.x, player.z - here.z
                if dx * dx + dz * dz <= 24 * 24 and not talking_to(resident.name) and not patrol.moving() then
                    patrol.move(resident.route[step])
                end
            end
            patrol = engine.create_grid_mover({cell = resident.cell, heading = resident.route[1],
                step_seconds = resident.pace, on_move_end = function()
                    step = step % #resident.route + 1
                    walk()
                end,
            })
            patrols[resident.name] = {mover = patrol, walk = walk}
            engine.on_cleanup(function() patrols[resident.name] = nil end)
            engine.on_mount(walk)

            local options = interaction(resident, patrol.pose)
            options.heading = function()
                if not talking_to(resident.name) or patrol.moving() then return patrol.heading() end
                local here, there = patrol.cell(), mover.cell()
                local dx, dz = there.x - here.x, there.z - here.z
                if dx * dx > dz * dz then return if dx < 0 then "left" else "right" end
                return if dz < 0 then "up" else "down"
            end
            return avatar(patrol, resident.model, options)
        end

        local function dialogue_open()
            local current = conversation()
            if current == nil then return false end
            local patrol = patrols[current.name]
            return patrol == nil or not patrol.mover.moving()
        end

        local function open_door()
            if not outdoors() then return false end
            local ahead = mover.facing_cell()
            if not ahead or not doors[door_key(ahead)] then return false end
            local moved = mover.move(mover.heading())
            feedback = if moved then "" else "문 앞이 막혀 있어요."
            return true
        end

        engine.on_action(function(action)
            if conversation() ~= nil then
                if action == "cancel" then close_conversation() end
                return
            end
            if action == "interact" then
                if mover.moving() then return end
                local destination = exit_destination(mover.cell())
                if destination then
                    leave(destination)
                elseif not open_door() and not mover.interact() then
                    feedback = "앞에 살펴볼 대상이 없어요."
                end
            elseif action == "cancel" then
                feedback = ""
                if not mover.moving() then set_menu("journal") end
            else
                local moved, reason = mover.move(action)
                if moved then feedback = "" end
                if reason == "blocked" then feedback = "길이 막혀 있어요." end
            end
        end)

        read_status = function()
            local cell = mover.cell()
            local position = "위치 (" .. cell.x .. ", " .. cell.z .. ")"
            if mover.moving() then return position .. " · 이동 중" end
            local place = room()
            if place then position ..= " · " .. place end
            if conversation() ~= nil then return position end
            local ahead = mover.facing_cell()
            local facing = if ahead then mover.scene().block_at(ahead) else nil
            local target = if facing then targets[facing] else nil
            if feedback ~= "" then return position .. " · " .. feedback end
            if target == notice then return position .. " · 안내판 읽기" end
            if target then return position .. " · " .. (target.hint or target.name .. "에게 말 걸기") end
            if place then return position end
            local entrance = if ahead then doors[door_key(ahead)] else nil
            if entrance then return position .. " · " .. entrance.place.name .. " 들어가기" end
            local region = region_name(cell)
            if region then return position .. " · " .. region end
            return position
        end

        local Resident = engine.component(function(props) return create_resident(props.resident) end)
        local function residents_in_chunk(id)
            local people = {}
            for index, resident in resident_chunks[id] or {} do
                local declaration = Resident({resident = resident})
                people[index] = if resident.nearby then engine.when(function()
                    local cell = field_cell()
                    local dx, dz = cell.x - resident.cell.x, cell.z - resident.cell.z
                    return dx * dx + dz * dz <= 17 * 17
                end, declaration) else declaration
            end
            return people
        end
        local function active_room()
            local name = room()
            return if name then {name} else {}
        end
        local function in_cave() return room() == cave.name end
        local function in_room() return room() ~= nil end
        local function dry_room() return room() ~= nil and not in_cave() end
        local RoomPlayer = engine.component(function()
            return {
                avatar(mover, player_model, {scene = interior}),
                camera(mover, vec(1.4, 7.5, 7.4), vec(0.5, 0, 0.1)),
            }
        end)
        local function build_inside(place)
            return if place == cave then build_cave({
                engine.when(function() return not artifact() and quest() ~= "done" end,
                    interactive(tablet, {cell = vec(2, 0, 1), name = "오래된 풍향판", hint = "풍향판 챙기기",
                        on_use = recover_tablet})),
                engine.when(function() return not passage_open() end,
                    interactive(stone_gate, {cell = cave_end, name = "돌문", hint = "돌빗장 열기", on_use = unlatch_passage})),
            })
                else build_room(place, prop, visitor)
        end
        engine.mount({
            Block({cell = vec(0, -1, 0), occupied_size = vec(9, 1, 8),
                model = function() return if in_cave() then cave_floor else room_floor end,
                model_offset = vec(4.5, 0.875, 4)}),
            Block({cell = vec(0, 0, 0), occupied_size = vec(9, 1, 1), model = room_wall,
                model_offset = vec(4.5, 0, 0.5), placed = dry_room}),
            engine.when(in_room, RoomPlayer()),
            engine.SceneEnvironment({ambient_color = color(1, 0.92, 0.78), ambient_brightness = 180,
                sun_time = 13, sun_shadows = true, sun_shadow_distance = 16, sun_intensity = 3700, placed = dry_room}),
            engine.SceneEnvironment({ambient_color = color(0.60, 0.73, 0.84), ambient_brightness = 38,
                sun_intensity = 0, sun_shadows = false, placed = in_cave}),
            engine.PointLight({placed = in_cave, position = function()
                local pose = if in_cave() then mover.pose() else room_start
                return vec(pose.x + 0.5, pose.y + 1.4, pose.z + 0.5)
            end, color = color(1, 0.77, 0.47), intensity = 88000, range = 6}),
            CellZone({cells = {room_exit, cave_end}, on_arrive = function(event)
                if event.mover ~= mover or event.cause ~= "move" then return end
                local destination = exit_destination(event.to_cell)
                if destination then leave(destination) end
            end}),
            engine.for_each(active_room, function(name) return name end,
                function(name) return build_inside(by_name[name()]) end),
        }, {scene = interior})

        return {
            active_land(field_cell, residents_in_chunk),
            interactive(sign_model, notice), interactive(sign_model, trail_sign), interactive(sign_model, cave_sign),
            engine.when(function() return not supplies() end,
                interactive(cache, {cell = vec(3, 0, 30), name = "들길 보급함", hint = "보급함 열기", on_use = find_supplies})),
            CellZone({cells = thresholds, on_arrive = function(event)
                if event.mover == mover and event.cause == "move" then visit(doors[door_key(event.to_cell)], event.to_cell) end
            end}),
            avatar(mover, player_model),
            -- Keep all four screen corners on streamed terrain while the mover targets the next cell.
            camera(mover, vec(1.6, 9.0, 8.4), vec(0.65, 0, -0.25), 59),
            engine.SceneEnvironment({ambient_color = color(0.91, 0.95, 1), ambient_brightness = 115,
                sun_time = 12, sun_intensity = 6700, sun_shadows = true, sun_shadow_distance = 40}),
            engine.Dialogue({
                open = dialogue_open,
                speaker = function() return conversation().name end,
                pages = function() return conversation().pages end,
                on_close = close_conversation,
            }),
            engine.Screen({open = function() return menu() ~= nil end,
                title = function() return ({shop = shop.name, bag = "가방", map = "바람 지도",
                    quest = "의뢰"})[menu()] or "여행 수첩" end,
                text = journal_text, choices = journal_choices, on_select = journal_select, on_cancel = close_menu}),
        }
    end)

    local unmount = engine.mount(Town())
    return unmount, function() return read_status() end
end
