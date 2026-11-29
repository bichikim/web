--!strict
return function()
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end
    local radius = 0.5
    local stone = engine.create_sphere_model({radius = radius, color = {r = 0.43, g = 0.52, b = 0.62}})
    local fleck = engine.create_sphere_model({radius = 0.10, color = {r = 0.96, g = 0.67, b = 0.24}})
    local floor = engine.create_box_model({size = vec(6, 1, 1), color = {r = 0.30, g = 0.37, b = 0.35}})
    local wall = engine.create_box_model({size = vec(1, 2, 1), color = {r = 0.64, g = 0.34, b = 0.28}})
    local floor_cells = {}
    for x = 0, 5 do floor_cells[#floor_cells + 1] = vec(x, 0, 0) end
    local read_preview: (() -> string)?
    local labels = {ready = "준비", falling = "낙하 중", sliding = "구르는 중",
        blocked = "벽에 닿아 멈춤", rest = "마찰로 멈춤"}

    local function angle(x)
        return -x * (180 / 3.141592653589793) / radius
    end

    local function decimal(value)
        local hundredths = (value * 100 + 0.5) // 1
        local remainder = hundredths % 100
        return (hundredths // 100) .. "." .. (if remainder < 10 then "0" else "") .. remainder
    end

    local function describe(name, body, stop)
        local pose = stop.pose or body.pose()
        return name .. " " .. labels[body.phase()] .. " · 위치 (" .. decimal(pose.x) .. ", "
            .. decimal(pose.y) .. ", " .. pose.z .. ") · 회전 " .. ((angle(pose.x) + 0.5) // 1)
            .. "° · 속도 " .. decimal(pose.speed) .. "칸/초"
            .. (if stop.count > 0 then " · 정지 이벤트 " .. stop.count .. "회" else "")
    end

    local function stop_tracker()
        local stop, set_stop = engine.create_signal({count = 0})
        return stop, function(event)
            set_stop({count = stop().count + 1, pose = event.pose})
        end, function() set_stop({count = 0}) end
    end

    local function boulder(body, on_click, on_stop, color)
        return engine.PhysicsBlock({
            body = body,
            occupied_cells = {vec(0, 0, 0)},
            on_click = on_click,
            on_stop = on_stop,
            children = engine.Group({
                position = vec(radius, radius, radius),
                rotation = function() return {z = angle(body.pose().x)} end,
                children = {
                    engine.Mesh({model = stone, color = color}),
                    engine.Mesh({model = fleck, offset = vec(0.04, 0.32, 0.34)}),
                    engine.Mesh({model = fleck, offset = vec(0.25, -0.14, 0.38), scale = vec(0.6, 0.6, 0.6)}),
                },
            }),
        })
    end

    local function track(z)
        return engine.Block({cell = vec(0, -1, z), occupied_cells = floor_cells,
            model = floor, model_offset = vec(3, 0.5, 0.5)})
    end

    local Demo = engine.component(function()
        local blue = engine.create_grid_physics({cell = vec(0, 3, 0), friction = 1.15})
        local orange = engine.create_grid_physics({cell = vec(0, 3, 2), friction = 1})
        local blue_stop, on_blue_stop, clear_blue_stop = stop_tracker()
        local orange_stop, on_orange_stop, clear_orange_stop = stop_tracker()

        local function on_click()
            if blue.phase() == "ready" and orange.phase() == "ready" then
                blue.start({x = 24})
                orange.start({x = 1})
            elseif blue.phase() == "blocked" and orange.phase() == "rest" then
                if blue.reset() then clear_blue_stop() end
                if orange.reset() then clear_orange_stop() end
            end
        end

        read_preview = function()
            return describe("파랑", blue, blue_stop()) .. " / " .. describe("주황", orange, orange_stop())
        end
        return {
            boulder(blue, on_click, on_blue_stop),
            boulder(orange, on_click, on_orange_stop, {r = 0.85, g = 0.42, b = 0.17}),
            track(0),
            track(2),
            engine.Block({cell = vec(5, 0, 0), occupied_cells = {vec(0, 0, 0), vec(0, 1, 0)},
                model = wall, model_offset = vec(0.5, 1, 0.5)}),
            engine.Camera({position = vec(5.2, 5.5, 11), target = vec(2.6, 1.2, 1.4), fov = 45}),
        }
    end)

    local unmount = engine.mount(Demo())
    return unmount, function() return if read_preview then read_preview() else "" end
end
