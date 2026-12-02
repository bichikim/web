--!strict
local shared = require("./shared")
local vec, voxel, character = shared.vec, shared.voxel, shared.character
local Mesh, Group = engine.Mesh, engine.Group
local yaw = {up = 180, down = 0, left = -90, right = 90}
local avatar_center = vec(0.5, 0, 0.5)
local detailed, distant = {max = 17.5}, {min = 17.5, max = 27}

return function(chunk_coord, chunk_id)
    local field = engine.default_scene
    local player_model, leg_model = character("player"), voxel("leg")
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

    local function avatar_meshes(model, gait)
        local function limb(mesh, pivot, length, swing)
            return Group({position = pivot,
                rotation = if gait then function() return vec(gait().swing * swing, 0, 0) end else nil,
                children = Mesh({model = mesh, offset = vec(0, -length, 0), render_range = detailed}),
            })
        end
        return {
            Mesh({model = model.body, render_range = detailed}),
            limb(leg_model, vec(-0.125, 1 / 3, 0), 1 / 3, -1),
            limb(leg_model, vec(0.125, 1 / 3, 0), 1 / 3, 1),
            limb(model.arm, vec(-0.26, 0.60, 0), 5 / 12, 0.7),
            limb(model.arm, vec(0.26, 0.60, 0), 5 / 12, -0.7),
            Mesh({model = model.distant, render_range = distant}),
        }
    end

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
        local neutral = vec(0, 0, 0)
        local pose = mover.offset(function() return vec(0.5, gait().lift, 0.5) end)
        return engine.GridBody({
            mover = mover, on_spawn = options.on_spawn,
            on_interact = options.on_interact, on_click = options.on_click,
            children = Group({
                position = function() return if mover.scene() == scene then pose() else avatar_center end,
                rotation = function()
                    if mover.scene() ~= scene then return neutral end
                    local facing = if options.heading then options.heading() else mover.heading()
                    return vec(0, yaw[facing], 0)
                end,
                children = avatar_meshes(model, gait),
            }),
        })
    end

    local function create_resident(resident, context)
        local mover, patrols = context.mover, context.patrols
        local outdoors, talking_to, interaction = context.outdoors, context.talking_to, context.interaction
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

    return {
        avatar = avatar, avatar_meshes = avatar_meshes, avatar_center = avatar_center, yaw = yaw,
        player_model = player_model, yeoul = yeoul, danwoo = danwoo,
        resident_chunks = resident_chunks, create_resident = create_resident,
    }
end
