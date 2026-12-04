--!strict
local shared = require("./town/shared")
local create_map = require("./town/map")
local create_npc = require("./town/npc")
local create_market = require("./town/shop")
local progress = require("./town/save")
local bind_controls = require("./common/controls")

return function(launch)
    local saved, read_error
    if launch ~= "new" then
        saved, read_error = progress.read()
        if launch == "continue" and saved == nil then
            return read_error or "이어할 저장 기록이 없습니다."
        end
    end
    bind_controls()
    local previous = saved or {}
    local Block, Group = engine.Block, engine.Group
    local field, interior = engine.default_scene, engine.create_scene()
    local vec, color, voxel, single = shared.vec, shared.color, shared.voxel, shared.single
    local default_spawn = {cell = vec(6, 0, 7), heading = "right"}
    local landscape = create_map()
    local active_land, places, region_name = landscape.active_land, landscape.places, landscape.region_name
    local observatory, shop, cave = landscape.observatory, landscape.shop, landscape.cave
    local room_doors, room_start = landscape.room_doors, landscape.room_start
    local cave_mouth, cave_entry = landscape.cave_mouth, landscape.cave_entry
    local cave_end, cave_exit = landscape.cave_end, landscape.cave_exit
    local npc = create_npc(landscape.chunk_coord, landscape.chunk_id)
    local avatar, avatar_meshes, avatar_center, yaw = npc.avatar, npc.avatar_meshes, npc.avatar_center, npc.yaw
    local player_model, resident_chunks, danwoo, yeoul = npc.player_model, npc.resident_chunks, npc.danwoo, npc.yeoul
    local sign_model = voxel("sign")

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
    local room_floor, room_wall, doorway = voxel("room-floor"), voxel("room-backwall"), voxel("room-door")
    local bookcase, cot, counter = voxel("bookcase"), voxel("room-cot"), voxel("room-counter")
    local stock = voxel("shop-stock")
    local crate, cache = voxel("supply-crate"), voxel("field-cache")
    local cave_floor, ridges, tablet = voxel("cave-floor"), voxel("cave-ridges"), voxel("cave-tablet")
    local stone_gate = voxel("cave-rock")
    local discovery_sound = engine.load_sound("chime.wav")
    local arrows = {up = "↑", down = "↓", left = "←", right = "→"}
    local room_size = vec(9, 1, 8)
    local read_status, read_minimap, read_unsaved

    local function camera(mover, offset, target_offset, max_horizontal_fov)
        return engine.FollowCamera({mover = mover, offset = offset, target_offset = target_offset,
            fov = 39, max_horizontal_fov = max_horizontal_fov})
    end

    local function furniture(model, cell, width, depth, events, turn)
        events = events or {}
        return Block({model = model, cell = cell, occupied_size = vec(width, 1, depth),
            model_offset = vec(width / 2, 0, depth / 2), model_rotation = turn and vec(0, turn, 0),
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
        local supplies, set_supplies = engine.create_signal(previous.supplies == true)
        local quest, set_quest = engine.create_signal(if previous.quest == "search" or previous.quest == "done"
            then previous.quest else "new")
        local artifact, set_artifact = engine.create_signal(previous.artifact == true)
        local passage_open, set_passage_open = engine.create_signal(previous.passage_open == true)
        local targets, patrols = {}, {}
        local feedback = ""

        local function resume_patrols()
            for _, patrol in patrols do patrol.walk() end
        end

        local function cell_key(cell) return cell.x .. "/" .. cell.z end
        local entrances, by_name = {}, {}
        local function add_entrance(place, approach, destination)
            by_name[place.name] = place
            entrances[cell_key(approach)] = {place = place, destination = destination, enter = place.enter or "up"}
        end
        for _, place in places do add_entrance(place, place.door, room_doors[place.enter].start) end
        add_entrance(cave, cave.door, room_start)
        add_entrance(cave, cave.other_door, cave_entry)

        local start_cell, start_room = previous.cell or default_spawn.cell, previous.room
        local restore_message = read_error
        if start_room and (by_name[start_room] == nil or start_cell.x < 0 or start_cell.x >= room_size.x
            or start_cell.z < 0 or start_cell.z >= room_size.z) then
            start_cell, start_room = default_spawn.cell, nil
            restore_message = "저장한 장소를 찾을 수 없어 마을에서 시작했어요."
        end
        local room, set_room = engine.create_signal(start_room)

        local delayed_resident, resident_released, release_resident
        if saved and not start_room then
            local id = landscape.chunk_id(landscape.chunk_coord(start_cell.x), landscape.chunk_coord(start_cell.z))
            for _, resident in resident_chunks[id] or {} do
                if resident.cell.x == start_cell.x and resident.cell.z == start_cell.z then
                    delayed_resident = resident
                    local released, set_released = engine.create_signal(false)
                    resident_released = released
                    release_resident = function()
                        if not released() then set_released(true) end
                    end
                    break
                end
            end
        end

        local function room_door()
            return room_doors[(by_name[room()] or cave).enter or "up"]
        end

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

        local mover, market, baseline
        local function current_progress()
            return {cell = mover.cell(), room = room(), heading = mover.heading(),
                coins = market.coins(), lamp = market.has_lamp(), map = market.has_map(),
                supplies = supplies(), quest = quest(), artifact = artifact(), passage_open = passage_open()}
        end
        market = create_market({
            artifact = artifact, quest = quest, shop_name = shop.name,
            coins = previous.coins, lamp = previous.lamp, map = previous.map,
            restore_message = restore_message,
            location = function() return room() or region_name(mover.cell()) or "버드나루" end,
            on_buy = function() engine.play_sound(discovery_sound) end,
            on_save = function()
                local current = current_progress()
                local written, write_error = progress.write(current)
                if written then baseline = current end
                return written, write_error
            end,
        })
        local function travel(scene, cell, name)
            if not mover.transfer(scene, cell) then return false end
            set_room(name)
            feedback = ""
            return true
        end
        local function visit(entrance)
            local place = entrance.place
            if place == cave and not market.has_lamp() then
                message("울림굴", "안쪽이 너무 어두워요. 갈대상회에서 등불을 구해 오세요.")
                return
            end
            if entrance.destination == cave_entry and not passage_open() then
                message("숲 쪽 돌문", "문 안쪽에 빗장이 걸려 있어요. 개울 가까운 입구로 들어가면 열 수 있겠어요.")
                return
            end
            travel(interior, entrance.destination, place.name)
        end

        local function exit_destination(cell, direction)
            if not cell or cell.y ~= 0 then return end
            local key = cell_key(cell)
            local door = room_door()
            if direction == door.out and key == cell_key(door.cell) then
                return by_name[room()].door
            end
            if direction == "right" and room() == cave.name and key == cell_key(cave_exit) and passage_open() then
                return cave.other_door
            end
        end

        local on_move_end = if delayed_resident then function()
            release_resident()
            resume_patrols()
        end else resume_patrols
        mover = engine.create_grid_mover({scene = if start_room then interior else field,
            cell = start_cell, heading = if arrows[previous.heading] then previous.heading else default_spawn.heading,
            step_seconds = 0.15,
            on_move_end = on_move_end, on_transfer = release_resident, on_move_blocked = function(event)
                if event.cause ~= "move" then return end
                local entrance = if event.scene == field and event.blocker
                    then entrances[cell_key(event.from_cell)] else nil
                local destination = if event.scene == interior and event.blocker
                    then exit_destination(event.to_cell, event.direction) else nil
                if entrance and event.direction == entrance.enter then
                    visit(entrance)
                elseif destination then
                    if not travel(field, destination) then feedback = "출구가 막혀 있어요." end
                else
                    feedback = "길이 막혀 있어요."
                end
            end})
        baseline = current_progress()
        read_unsaved = function() return progress.changed(baseline, current_progress()) end
        if start_room then interior.activate() end
        local function outdoors() return mover.scene() == field end
        local function field_cell()
            if outdoors() then return mover.cell() end
            if room() ~= cave.name then return by_name[room()].door end
            -- Stream toward the next cave exit.
            local depth = room_start.z
            local distance = math.max(0, depth - mover.cell().z)
            return vec(cave.door.x + (cave.other_door.x - cave.door.x) * distance // depth, 0,
                cave.door.z + (cave.other_door.z - cave.door.z) * distance // depth)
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
                    if conversation() ~= nil or market.is_open() or mover.moving() then return end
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
                market.add_coins(8)
                engine.play_sound(discovery_sound)
                message("연구원 해온", "풍향판을 찾으셨군요! 길을 밝혀 준 답례로 8닢을 드릴게요.")
            else
                set_quest("search")
                message("연구원 해온", "울림굴에 두고 온 풍향판을 찾아 주시겠어요?",
                    "갈대상회에서 등불을 챙기세요. 남쪽 개울 너머 바위 입구로 가면 됩니다.")
            end
        end

        local function visitor(place)
            local target = {cell = vec(4, 0, 3), name = "지기", pages = {place.description}}
            if place == shop then
                target.name, target.on_use = "상인 연비", market.open_shop
            elseif place == observatory then
                target.name, target.on_use = "연구원 해온", speak_to_keeper
            else
                target.name = if place.kind == "tower" then "등대지기" else "관리인"
            end
            local events = interaction(target, function() return target.cell end)
            local model = if place.kind == "tower" then danwoo else yeoul
            return Block({cell = target.cell, occupied_cells = single,
                on_spawn = events.on_spawn, on_interact = events.on_interact, on_click = events.on_click,
                children = Group({position = avatar_center, children = avatar_meshes(model)}),
            })
        end

        local function find_supplies()
            set_supplies(true)
            market.add_coins(3)
            engine.play_sound(discovery_sound)
            message("들길 보급함", "여행자들이 두고 간 3닢을 챙겼어요. 고장 난 빗장은 정리해 두었어요.")
        end

        local function unlatch_passage()
            set_passage_open(true)
            feedback = "돌빗장을 열었어요. 앞으로 이 길을 오갈 수 있어요."
            engine.play_sound(discovery_sound)
        end

        local function dialogue_open()
            local current = conversation()
            if current == nil then return false end
            local patrol = patrols[current.name]
            return patrol == nil or not patrol.mover.moving()
        end

        engine.on_action(function(action)
            if conversation() ~= nil then
                if action == "cancel" then close_conversation() end
                return
            end
            if action == "interact" then
                if mover.moving() then return end
                if not mover.interact() then feedback = "앞에 살펴볼 대상이 없어요." end
            elseif action == "cancel" then
                feedback = ""
                if not mover.moving() then market.open_journal() end
            else
                if mover.move(action) then feedback = "" end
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
            local direction = mover.heading()
            if place then
                if exit_destination(ahead, direction) then
                    return position .. " · 밖으로 나가기 (" .. arrows[direction] .. ")"
                end
                return position
            end
            local entrance = entrances[cell_key(cell)]
            if entrance and direction == entrance.enter then
                return position .. " · " .. entrance.place.name .. " 들어가기 (" .. arrows[direction] .. ")"
            end
            local region = region_name(cell)
            if region then return position .. " · " .. region end
            return position
        end

        read_minimap = landscape.minimap(mover, outdoors)

        local patrol_context = {
            mover = mover, patrols = patrols, outdoors = outdoors, talking_to = talking_to, interaction = interaction,
        }
        local Resident = engine.component(function(props)
            return npc.create_resident(props.resident, patrol_context)
        end)
        local function residents_in_chunk(id)
            local people = {}
            for index, resident in resident_chunks[id] or {} do
                local declaration = Resident({resident = resident})
                people[index] = if resident.nearby or resident == delayed_resident then engine.when(function()
                    if resident == delayed_resident and not resident_released() then return false end
                    if not resident.nearby then return true end
                    local cell = field_cell()
                    local dx, dz = cell.x - resident.cell.x, cell.z - resident.cell.z
                    return dx * dx + dz * dz <= 17 * 17
                end, declaration) else declaration
            end
            return people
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
            local door = room_door()
            local exit = furniture(if place == cave then cave_mouth else doorway, door.cell, 1, 1, nil, yaw[door.out] + 180)
            if place == cave then
                return {exit, build_cave({
                    furniture(cave_mouth, cave_exit, 1, 1, nil, -90),
                    engine.when(function() return not artifact() and quest() ~= "done" end,
                        interactive(tablet, {cell = vec(2, 0, 1), name = "오래된 풍향판", hint = "풍향판 챙기기",
                            on_use = recover_tablet})),
                    engine.when(function() return not passage_open() end,
                        interactive(stone_gate, {cell = cave_end, name = "돌문", hint = "돌빗장 열기", on_use = unlatch_passage})),
                })}
            end
            local north = door.out == "up"
            return {exit, build_room(place, prop, visitor),
                furniture(room_wall, vec(0, 0, if north then 7 else 0), 9, 1, nil, if north then 180 else 0)}
        end
        engine.mount({
            Block({cell = vec(0, -1, 0), occupied_size = room_size,
                model = function() return if in_cave() then cave_floor else room_floor end,
                model_offset = vec(4.5, 0.875, 4)}),
            engine.when(in_room, RoomPlayer()),
            engine.SceneEnvironment({ambient_color = color(1, 0.92, 0.78), ambient_brightness = 180,
                sun_time = 13, sun_shadows = true, sun_shadow_distance = 16, sun_intensity = 3700, placed = dry_room}),
            engine.SceneEnvironment({ambient_color = color(0.60, 0.73, 0.84), ambient_brightness = 38,
                sun_intensity = 0, sun_shadows = false, placed = in_cave}),
            engine.PointLight({placed = in_cave, position = function()
                local pose = if in_cave() then mover.pose() else room_start
                return vec(pose.x + 0.5, pose.y + 1.4, pose.z + 0.5)
            end, color = color(1, 0.77, 0.47), intensity = 88000, range = 6}),
            engine.for_each(function() return {room()} end, function(name) return name end,
                function(name) return build_inside(by_name[name()]) end),
        }, {scene = interior})

        return {
            active_land(field_cell, residents_in_chunk),
            interactive(sign_model, notice), interactive(sign_model, trail_sign), interactive(sign_model, cave_sign),
            engine.when(function() return not supplies() end,
                interactive(cache, {cell = vec(3, 0, 30), name = "들길 보급함", hint = "보급함 열기", on_use = find_supplies})),
            avatar(mover, player_model),
            -- Keep camera corners within streamed terrain.
            camera(mover, vec(1.6, 9.0, 8.4), vec(0.65, 0, -0.25), 59),
            engine.SceneEnvironment({ambient_color = color(0.91, 0.95, 1), ambient_brightness = 115,
                sun_time = 12, sun_intensity = 6700, sun_shadows = true, sun_shadow_distance = 40}),
            engine.Dialogue({
                open = dialogue_open,
                speaker = function() return conversation().name end,
                pages = function() return conversation().pages end,
                on_close = close_conversation,
            }),
            market.screen(),
            engine.HUD({anchor = "top_left", items = {
                {label = "소지금", text = function() return market.coins() .. "닢" end},
                {label = "등불", text = function() return if market.has_lamp() then "있음" else "없음" end},
            }}),
        }
    end)

    local unmount = engine.mount(Town())
    return unmount, read_status, read_minimap, read_unsaved
end
