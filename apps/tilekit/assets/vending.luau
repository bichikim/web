--!strict
local bind_controls = require("./common/controls")
return function()
    bind_controls()
    local Block = engine.Block
    local GridBody, FollowCamera = engine.GridBody, engine.FollowCamera
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end
    local function box(x: number, y: number, z: number, r: number, g: number, b: number)
        return engine.create_box_model({size = vec(x, y, z), color = {r = r, g = g, b = b}})
    end

    local ox = engine.load_model("polyfork/ox.glb")
    local idle = {clip = ox.clip("Idle")}
    local walk = {clip = ox.clip("Walk"), speed = 5}
    local yaw = {up = 180, right = 90, down = 0, left = -90}
    local floor = box(4, 0.22, 4, 0.56, 0.64, 0.49)
    local cabinet = engine.load_model("voxel/vending-64.glb")
    local footprint = {vec(0, 0, 0)}
    local ground_cells = {}
    for z = 0, 3 do
        for x = 0, 3 do ground_cells[#ground_cells + 1] = vec(x, 0, z) end
    end
    local read_preview: (() -> string)?

    local VendingMachine = engine.component(function(props)
        return Block({
            cell = props.cell, occupied_cells = footprint, model = cabinet,
            model_offset = vec(0.5, 0, 0.5), model_rotation = {y = -90},
            on_interact = props.on_interact,
            on_click = props.on_click,
            children = engine.PointLight({
                position = vec(0.1, 0.9, 0.5), color = {r = 0.46, g = 0.97, b = 0.65},
                intensity = function() return if props.opened() then 3000 else 0 end,
                range = 2,
            }),
        })
    end)

    local Game = engine.component(function()
        local opened, set_opened = engine.create_signal(false)
        local bottles, set_bottles = engine.create_signal(0)
        local mover = engine.create_grid_mover({cell = vec(1, 0, 2), heading = "right", step_seconds = 0.25})
        local feedback = ""

        local function open_machine(target)
            if not opened() then
                local used = not mover.moving() and engine.interact(target)
                feedback = if used then "" else "앞에 사용할 물체가 없어요."
            end
        end

        engine.on_action(function(action)
            if action == "interact" then
                local cell = mover.facing_cell()
                open_machine(if cell then mover.scene().block_at(cell) else nil)
                return
            end
            local moved, reason = mover.step(action)
            if moved then feedback = "" end
            if reason == "blocked" then feedback = "길이 막혀 있어요." end
        end)

        read_preview = function()
            local cell = mover.cell()
            local detail = if opened() then "자판기 · 물 받기"
                elseif mover.walking() then "이동 중" else feedback
            local status = "위치 (" .. cell.x .. ", " .. cell.z .. ") · 물 " .. bottles()
            return if detail == "" then status else status .. " · " .. detail
        end

        return {
            engine.Screen({
                open = opened, title = "자판기", text = "물 한 병을 받을까요?", choices = {"물 받기"},
                on_select = function()
                    set_bottles(bottles() + 1)
                    set_opened(false)
                    feedback = "물을 받았어요."
                end,
                cancel_label = "취소",
                on_cancel = function() set_opened(false) end,
            }),
            Block({cell = vec(0, -1, 0), occupied_cells = ground_cells, model = floor,
                model_offset = vec(2, 0.89, 2)}),
            VendingMachine({cell = vec(3, 0, 2), opened = opened,
                on_interact = function() set_opened(true) end,
                on_click = function(event) open_machine(event.current_target) end}),
            GridBody({mover = mover, model = ox, model_offset = vec(0.5, 0, 0.5),
                model_scale = vec(0.38, 0.38, 0.38),
                model_rotation = function() return {y = yaw[mover.heading()]} end,
                animation = function() return if mover.walking() then walk else idle end}),
            FollowCamera({mover = mover, offset = vec(-1.3, 5.3, 5.5), fov = 38}),
        }
    end)

    local unmount = engine.mount(Game())
    return unmount, function() return if read_preview then read_preview() else "" end
end
