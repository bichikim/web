local kind, fail, next_key = type, error, next

local function rate(value, default, name)
    if value == nil then return default end
    if kind(value) ~= "number" or not (value >= 0 and value <= 1000) then
        fail(name .. "는 0 이상 1000 이하의 수여야 합니다.", 0)
    end
    return value
end

local function position_changed(from, to)
    return from.x ~= to.x or from.y ~= to.y or from.z ~= to.z
end

return function(host, api, properties, tree, current_frame, owner, invoke)
    local active = {}
    local events = {}

    local function schedule(tick, running)
        active[tick] = if running then true else nil
        host.physics_pending(next_key(active) ~= nil)
    end

    function api.create_grid_physics(options)
        host.check()
        host.physics_options(options)
        local origin = host.grid_cell(options.cell)
        local gravity = rate(options.gravity, 9.8, "gravity")
        local friction = rate(options.friction, 0, "friction")
        local pose, set_pose = api.create_signal({x = origin.x, y = origin.y, z = origin.z, speed = 0})
        local phase, set_phase = api.create_signal("ready")
        local block, previous, requested_frame, physical_request
        local placement, on_move, on_stop, pending
        local detached = false
        local direction_x, direction_z, fall_speed, speed = 0, 0, 0, 0
        local body = {pose = pose, phase = phase}

        body.cell = api.create_memo(function()
            local value = pose()
            return {x = value.x // 1, y = value.y // 1, z = value.z // 1}
        end)

        function body.offset(value)
            return function()
                local offset = if kind(value) == "function" then value() else value
                return offset or {x = 0, y = 0, z = 0}
            end
        end

        local function notify(from, reason)
            if pending then
                pending.reason = reason or pending.reason
                return
            end
            local update = {from = from, reason = reason}
            pending = update
            events[#events + 1] = function()
                if pending ~= update then return end
                pending = nil
                local scope, target, final = placement, block, pose()
                local move, stop = on_move, on_stop
                local moved = move and position_changed(update.from, final)
                if requested_frame == current_frame() then requested_frame = nil end
                if not moved and not (stop and update.reason) then return end
                return function()
                    if not scope.active then return end
                    if moved then
                        local event = {target = target, previous_pose = update.from, pose = final}
                        host.seal_event(event)
                        invoke(scope, move, event)
                    end
                    if scope.active and stop and update.reason then
                        local event = {target = target, pose = final, reason = update.reason}
                        host.seal_event(event)
                        invoke(scope, stop, event)
                    end
                end
            end
        end

        local function tick(seconds)
            local x, y, z, next_fall_speed, next_speed, status = host.physics_motion(
                block, seconds, gravity, friction, direction_x, direction_z, fall_speed, speed)
            local from = pose()
            local last_phase = phase()
            local moved = x ~= 0 or y ~= 0 or z ~= 0
            if moved then previous, requested_frame, physical_request = from, current_frame(), true end
            fall_speed, speed = next_fall_speed, next_speed
            local speed_now = if status == "falling" then fall_speed else speed
            if moved or from.speed ~= speed_now then
                set_pose({x = from.x + x, y = from.y + y, z = from.z + z, speed = speed_now})
            end
            set_phase(status)
            local stopped = status == "blocked" or status == "rest"
            local reason = if stopped and (last_phase == "sliding" or last_phase == "falling") then status else nil
            if (moved and on_move) or (reason and on_stop) then notify(from, reason) end
            if stopped then schedule(tick, false) end
        end

        local function snap(target, status)
            schedule(tick, false)
            fall_speed, speed = 0, 0
            set_pose({x = target.x, y = target.y, z = target.z, speed = 0})
            set_phase(status)
        end

        local function idle()
            return block ~= nil and not active[tick] and requested_frame ~= current_frame()
        end

        function body.start(velocity)
            host.check()
            if not idle() then return false end
            direction_x, direction_z, speed = host.physics_velocity(velocity)
            fall_speed = 0
            schedule(tick, true)
            tick(0)
            return true
        end

        function body.reset()
            host.check()
            if not idle() then return false end
            local from = pose()
            if host.physics_blocked(block, origin.x - from.x, origin.y - from.y, origin.z - from.z) then return false end
            previous, requested_frame, physical_request = from, current_frame(), false
            snap(origin, "ready")
            return true
        end

        return host.physics_body(body, {
            position = function()
                local value = pose()
                return {x = value.x, y = value.y, z = value.z}
            end,
            attach = function(target, move, stop)
                if block then fail("격자 물리 제어기는 블록 하나에 연결하세요.", 0) end
                block, placement, on_move, on_stop = target, owner(), move, stop
                if detached then
                    detached = false
                    snap(pose(), "ready")
                end
                api.on_cleanup(function()
                    schedule(tick, false)
                    block, detached, requested_frame = nil, true, nil
                    placement, on_move, on_stop, pending = nil, nil, nil, nil
                end)
            end,
            blocked = function()
                if requested_frame == current_frame() then
                    requested_frame = nil
                    snap(previous, "blocked")
                    if physical_request and on_stop then notify(previous, "blocked") end
                end
            end,
            pushed = function(delta)
                local from = pose()
                set_pose({x = from.x + delta.x, y = from.y + delta.y, z = from.z + delta.z, speed = from.speed})
                if on_move then notify(from) end
            end,
        })
    end

    api.PhysicsBlock = api.component(function(props)
        local binding = host.physics_binding(props.body)
        local options = properties.raw(props)
        local on_move = properties.callback(options.on_move, "on_move")
        local on_stop = properties.callback(options.on_stop, "on_stop")
        local on_spawn = properties.callback(options.on_spawn, "on_spawn")
        local on_blocked = properties.callback(options.on_blocked, "on_blocked")
        local block = {}
        for key, value in options do
            if key ~= "body" and key ~= "model" and key ~= "children" and key ~= "on_move" and key ~= "on_stop" then
                block[key] = value
            end
        end
        block.cell = binding.position
        block.on_spawn = function(target)
            binding.attach(target, on_move, on_stop)
            if on_spawn then return on_spawn(target) end
        end
        block.on_blocked = function(event)
            binding.blocked()
            if on_blocked then on_blocked(event) end
        end
        local token = tree.physics_block(options.model, block, options.children)
        tree.on_push(token, binding.pushed)
        return token
    end)

    return {
        tick = function(seconds) for tick in active do tick(seconds) end end,
        has_events = function() return #events > 0 end,
        dispatch_events = function()
            local queued = events
            events = {}
            local callbacks = {}
            for _, prepare in queued do
                local dispatch = prepare()
                if dispatch then callbacks[#callbacks + 1] = dispatch end
            end
            for _, dispatch in callbacks do dispatch() end
        end,
        clear_events = function() events = {} end,
    }
end
