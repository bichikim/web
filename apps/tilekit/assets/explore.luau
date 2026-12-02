--!strict
local bind_controls = require("./common/controls")
return function()
    bind_controls()
    local Block, Mesh = engine.Block, engine.Mesh
    local GridBody, FollowCamera = engine.GridBody, engine.FollowCamera
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end

    local function box(x: number, y: number, z: number, r: number, g: number, b: number)
        return engine.create_box_model({size = vec(x, y, z), color = {r = r, g = g, b = b}})
    end

    local footprint = {vec(0, 0, 0)}
    local row = {vec(0, 0, 0), vec(1, 0, 0), vec(2, 0, 0), vec(3, 0, 0), vec(4, 0, 0)}
    local grass = box(5, 0.22, 1, 0.35, 0.62, 0.36)
    local path = box(5, 0.22, 1, 0.71, 0.58, 0.38)
    local stone = box(0.9, 0.75, 0.9, 0.38, 0.43, 0.5)
    local jacket = box(0.48, 0.57, 0.37, 0.16, 0.63, 0.9)
    local coat = box(0.48, 0.57, 0.37, 0.94, 0.55, 0.19)
    local head = engine.create_sphere_model({radius = 0.21, color = {r = 0.99, g = 0.76, b = 0.60}})
    local marker = box(0.13, 0.12, 0.13, 0.98, 0.92, 0.33)
    local read_preview: (() -> string)?

    local function wall(x: number, z: number)
        return Block({cell = vec(x, 0, z), occupied_cells = footprint,
            model = stone, model_offset = vec(0.5, 0.375, 0.5)})
    end

    local Explore = engine.component(function()
        local dialogue = false
        local feedback = ""
        local guide
        local steps = 0
        local mover = engine.create_grid_mover({cell = vec(1, 0, 2), heading = "right", step_seconds = 0.16,
            on_step = function() steps += 1 end})

        local function nearby_guide()
            local here = mover.cell()
            local blocks = mover.scene().blocks_in_box(
                vec(here.x - 1, here.y, here.z - 1),
                vec(here.x + 1, here.y, here.z + 1))
            for _, hit in blocks do
                if hit.block == guide then return hit.block end
            end
        end

        engine.on_action(function(action)
            if dialogue then
                if action == "interact" or action == "cancel" then dialogue = false end
                return
            end
            if mover.walking() then return end
            if action == "interact" then
                feedback = if engine.interact(nearby_guide()) then "" else "주변에 대화할 사람이 없어요."
                return
            end
            if action == "cancel" then feedback = "" return end
            local _, reason = mover.step(action)
            feedback = if reason == "blocked" then "길이 막혀 있어요." else ""
        end)

        read_preview = function()
            local cell = mover.cell()
            local detail = if dialogue then "안내인: 마을에 온 걸 환영해요!"
                elseif mover.walking() then "이동 중" else feedback
            local state = "위치 (" .. cell.x .. ", " .. cell.z .. ") · 걸음 " .. steps
            return if detail == "" then state else state .. " · " .. detail
        end

        local terrain = {}
        for z = 0, 4 do
            terrain[#terrain + 1] = Block({cell = vec(0, -1, z), occupied_cells = row,
                model = if z == 2 then path else grass, model_offset = vec(2.5, 0.89, 0.5)})
        end
        return {
            terrain, wall(0, 2), wall(4, 1),
            GridBody({mover = mover, children = {
                Mesh({model = jacket, offset = mover.offset(vec(0.5, 0.285, 0.5))}),
                Mesh({model = head, offset = mover.offset(vec(0.5, 0.68, 0.5))}),
                Mesh({model = marker, offset = mover.offset(function()
                    local here = mover.cell()
                    local ahead = mover.facing_cell() or here
                    return vec(0.5 + (ahead.x - here.x) * 0.25, 0.4, 0.5 + (ahead.z - here.z) * 0.25)
                end)}),
            }}),
            Block({cell = vec(3, 0, 2), occupied_cells = footprint,
                model = coat, model_offset = vec(0.5, 0.285, 0.5),
                on_spawn = function(block) guide = block end,
                on_interact = function() dialogue = true end,
                children = {Mesh({model = head, offset = vec(0.5, 0.68, 0.5)})},
            }),
            FollowCamera({mover = mover, offset = vec(0.5, 5.5, 5.7),
                target_offset = vec(0.5, 0.15, 0.5), fov = 40}),
        }
    end)

    local unmount = engine.mount(Explore())
    return unmount, function() return if read_preview then read_preview() else "" end
end
