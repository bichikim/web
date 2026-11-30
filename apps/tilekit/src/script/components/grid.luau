local kind, fail, protect = type, error, pcall
local directions = {
    up = {x = 0, z = -1}, down = {x = 0, z = 1},
    left = {x = -1, z = 0}, right = {x = 1, z = 0},
}
local function add(a, b)
    return {x = a.x + b.x, y = a.y + b.y, z = a.z + b.z}
end
local function cell_key(cell)
    return cell.x .. ":" .. cell.y .. ":" .. cell.z
end
local function read(value)
    return if kind(value) == "function" then value() else value
end
local function visual_offset(mover, offset)
    local pose, cell = mover.pose(), mover.cell()
    return add({x = pose.x - cell.x, y = pose.y - cell.y, z = pose.z - cell.z}, offset)
end

return function(host, api, properties, owner, invoke, tree, create_tween, current_frame, enqueue, world_limit)
    local zones = {}
    local cancel_blocked = host.weak_table()
    local pushes = host.weak_table()
    local origin = {x = 0, y = 0, z = 0}
    local footprint = {origin}
    local camera_offset = {x = 0.5, y = 5.4, z = 5.8}
    local camera_target = {x = 0.5, y = 0.1, z = 0.5}

    local function notify_zones(event, get_location)
        local from_zones, to_zones = zones[event.from_scene], zones[event.to_scene]
        if not (from_zones or to_zones) then return end
        local from, to = cell_key(event.from_cell), cell_key(event.to_cell)
        local targets = {}
        local function add_target(zone, callback)
            if callback then targets[#targets + 1] = {zone.owner, callback} end
        end
        local same_scene = event.from_scene == event.to_scene
        if from_zones then
            for _, zone in from_zones do
                if zone.on_exit and zone.matches(from) and not (same_scene and zone.matches(to)) then
                    add_target(zone, zone.on_exit)
                end
            end
        end
        if to_zones then
            for _, zone in to_zones do
                if zone.on_enter and zone.matches(to) and not (same_scene and zone.matches(from)) then
                    add_target(zone, zone.on_enter)
                end
            end
            for _, zone in to_zones do
                if zone.matches(to) then
                    add_target(zone, zone.on_arrive)
                    if event.cause == "move" then add_target(zone, zone.on_step) end
                end
            end
        end
        local arrival = get_location()
        for _, target in targets do
            if get_location() ~= arrival then return end
            if target[1].active then invoke(target[1], target[2], event) end
        end
    end

    function api.create_grid_mover(options)
        host.lifecycle()
        local scene = host.scene({scene = options.scene or owner().scene})
        local start = host.grid_cell(options.cell)
        local seconds = options.step_seconds or 0.18
        if kind(seconds) ~= "number" or not (seconds > 0 and seconds <= 5) then
            fail("step_seconds는 0초보다 크고 5초 이하여야 합니다.", 0)
        end
        local scope = owner()
        local on_step = properties.callback(options.on_step, "on_step")
        local on_move_start = properties.callback(options.on_move_start, "on_move_start")
        local on_move_end = properties.callback(options.on_move_end, "on_move_end")
        local on_move_blocked = properties.callback(options.on_move_blocked, "on_move_blocked")
        local on_transfer = properties.callback(options.on_transfer, "on_transfer")
        local can_enter = options.can_enter
        if can_enter ~= nil and kind(can_enter) ~= "function" then fail("can_enter는 함수여야 합니다.", 0) end
        local heading = options.heading or "down"
        if not directions[heading] then fail("이동 방향이 유효하지 않습니다.", 0) end
        local location, set_location = api.create_signal({scene = scene, cell = start})
        local from, set_from = api.create_signal(start)
        local facing, set_facing = api.create_signal(heading)
        local progress, animate = create_tween(1, {easing = "linear"}, true)
        local movement
        local relocation = 0
        local arrival_frame, remaining_time = nil, 0
        local mover = {}

        function mover.scene() return location().scene end
        function mover.cell() return location().cell end
        mover.heading = facing
        function mover.moving() return progress() < 1 end
        mover.walking = mover.moving
        function mover.facing_cell()
            local direction = directions[facing()]
            local cell = mover.cell()
            local x, z = cell.x + direction.x, cell.z + direction.z
            if math.abs(x) <= world_limit and math.abs(z) <= world_limit then
                return {x = x, y = cell.y, z = z}
            end
        end

        mover.pose = api.create_memo(function()
            local start, target, t = from(), mover.cell(), progress()
            return {
                x = start.x + (target.x - start.x) * t,
                y = start.y + (target.y - start.y) * t,
                z = start.z + (target.z - start.z) * t,
            }
        end)

        function mover.offset(value)
            return function()
                return visual_offset(mover, read(value))
            end
        end

        local function snap(scene, cell)
            movement = nil
            relocation += 1
            arrival_frame, remaining_time = nil, 0
            set_location({scene = scene, cell = cell})
            set_from(cell)
            animate(1, 0)
        end

        local function standable(scene, cell)
            if not scene.can_stand(cell) then return false, "space" end
            if not can_enter then return true end
            host.begin_read()
            local ok, allowed = protect(can_enter, scene, cell)
            host.end_read()
            if not ok then fail(allowed, 0) end
            if kind(allowed) ~= "boolean" then fail("can_enter는 불리언을 반환해야 합니다.", 0) end
            return allowed, "rule"
        end

        local function blocked(event, reason, blocker)
            if not on_move_blocked then return end
            local payload = {mover = mover, scene = event.scene, from_scene = event.from_scene,
                to_scene = event.to_scene, from_cell = event.from_cell, to_cell = event.to_cell,
                cause = event.cause, direction = event.direction, reason = reason, blocker = blocker}
            host.seal_event(payload)
            enqueue(function()
                if scope.active then invoke(scope, on_move_blocked, payload) end
            end)
        end

        function mover.transfer(scene, cell)
            host.check()
            scene = host.scene({scene = scene})
            cell = host.grid_cell(cell)
            local previous = location()
            local allowed, reason = standable(scene, cell)
            if not allowed and not on_move_blocked then return false end
            local event = {mover = mover, scene = scene, from_scene = previous.scene, to_scene = scene,
                from_cell = previous.cell, to_cell = cell, cause = "transfer"}
            if not allowed then
                blocked(event, reason, if reason == "space" then host.blocker_at(scene, cell) else nil)
                return false
            end
            scene.activate()
            snap(scene, cell)
            if (on_transfer or zones[previous.scene] or zones[scene])
                and (previous.scene ~= scene or cell_key(previous.cell) ~= cell_key(cell)) then
                local arrival = location()
                host.seal_event(event)
                enqueue(function()
                    if not scope.active or location() ~= arrival then return end
                    if on_transfer then invoke(scope, on_transfer, event) end
                    if scope.active and location() == arrival then notify_zones(event, location) end
                end)
            end
            return true
        end

        function mover.move(action)
            host.check()
            local scene = mover.scene()
            if not directions[action] then return false, "unsupported" end
            if not scene.is_active then return false, "inactive" end
            if movement then return false, "busy" end
            set_facing(action)
            local start, target = mover.cell(), mover.facing_cell()
            local allowed, reason = false, "space"
            if target then
                target = host.grid_cell(target)
                allowed, reason = standable(scene, target)
            end
            if not allowed and not on_move_blocked then return false, "blocked" end
            local event = {scene = scene, from_scene = scene, to_scene = scene, from_cell = start,
                to_cell = target, mover = mover, cause = "move", direction = action}
            if not allowed then
                blocked(event, reason, if target and reason == "space" then host.blocker_at(scene, target) else nil)
                return false, "blocked"
            end
            host.seal_event(event)
            movement = event
            if on_move_start then
                enqueue(function()
                    if scope.active and movement == event then invoke(scope, on_move_start, event) end
                end)
            end
            set_from(start)
            set_location({scene = scene, cell = target})
            -- Reuse time within this frame while leaving the next arrival to a later frame.
            local elapsed = if arrival_frame == current_frame() and remaining_time < seconds
                then remaining_time else 0
            arrival_frame, remaining_time = nil, 0
            animate(elapsed / seconds, 0)
            animate(1, seconds - elapsed, function(remaining)
                movement = nil
                arrival_frame, remaining_time = current_frame(), remaining
                -- Queuing another step changes the target, but the completed arrival still happened.
                local arrived = relocation
                if on_move_end then invoke(scope, on_move_end, event) end
                if scope.active and relocation == arrived and on_step then invoke(scope, on_step, event) end
                if scope.active and relocation == arrived then notify_zones(event, location) end
            end)
            return true
        end
        mover.step = mover.move

        function mover.cancel_step()
            host.check()
            if movement then snap(mover.scene(), from()) end
        end
        cancel_blocked[mover.cancel_step] = function(collision)
            local event = movement
            if event then
                mover.cancel_step()
                blocked(event, "layout", collision.blocker)
            end
        end
        pushes[mover.cancel_step] = function(delta)
            snap(mover.scene(), host.grid_cell(add(mover.cell(), delta)))
        end
        api.on_cleanup(function()
            cancel_blocked[mover.cancel_step], pushes[mover.cancel_step] = nil, nil
        end)

        function mover.interact(expected_target)
            host.check()
            local scene = mover.scene()
            if movement or not scene.is_active then return false end
            local adjacent = mover.facing_cell()
            if not adjacent then return false end
            local cell = host.grid_cell(adjacent)
            local target = scene.block_at(cell)
            if target == nil or (expected_target ~= nil and target ~= expected_target) then return false end
            return tree.interact({scene = scene, target = target, cell = cell, mover = mover})
        end

        host.seal_event(mover)
        return mover
    end

    api.GridBody = api.component(function(props)
        local scene = owner().scene
        local block = {}
        local options = properties.raw(props)
        for key, value in options do
            if key ~= "mover" then block[key] = value end
        end
        local switching = properties.is_field(options.mover)
        local candidate, committed
        local blocked = properties.callback(block.on_blocked, "on_blocked")
        block.cell = if switching then function()
            candidate = props.mover
            return candidate.cell()
        end else props.mover.cell
        block.occupied_cells = footprint
        block.placed = function()
            if props.mover.scene() ~= scene then return false end
            local placed = props.placed
            return placed == nil or read(placed)
        end
        if options.model ~= nil or options.model_offset ~= nil then
            block.model_offset = function()
                return visual_offset(props.mover, read(props.model_offset) or origin)
            end
        end
        block.on_blocked = function(event)
            local function cancel(mover)
                local notify = cancel_blocked[mover.cancel_step]
                if notify then notify(event) else mover.cancel_step() end
            end
            if switching then
                -- Reject the new attachment without canceling its independent movement.
                if candidate == committed then cancel(candidate) end
            else
                cancel(props.mover)
            end
            if blocked then blocked(event) end
        end
        local token = api.Block(block)
        tree.on_push(token, function(delta)
            local push = pushes[props.mover.cancel_step]
            if push then push(delta) end
        end)
        if switching then
            tree.on_commit(token, function(placed) committed = if placed then candidate else nil end)
        end
        return token
    end)

    api.FollowCamera = api.component(function(props)
        local scene = owner().scene
        local options = properties.raw(props)
        local present = api.create_memo(function() return props.mover.scene() == scene end)
        return api.Camera({
            placed = function()
                if not present() then return false end
                local placed = props.placed
                return placed == nil or read(placed)
            end,
            position = function()
                return if present() then add(props.mover.pose(), read(props.offset) or camera_offset) else camera_offset
            end,
            target = function()
                return if present() then add(props.mover.pose(), read(props.target_offset) or camera_target) else camera_target
            end,
            active = options.active,
            fov = options.fov,
            max_horizontal_fov = options.max_horizontal_fov,
        })
    end)

    local function index_cells(cells)
        host.array(cells)
        local indexed = {}
        for _, cell in cells do indexed[cell_key(host.grid_cell(cell))] = true end
        return indexed
    end

    local function mount_zone(props, legacy)
        local options = properties.raw(props)
        local on_step = if legacy then properties.callback(options.on_step, "on_step") else nil
        if legacy and not on_step then fail("StepZone에는 on_step이 필요합니다.", 0) end
        local scope = owner()
        local cells = if kind(options.cells) == "function"
            then api.create_memo(function() return index_cells(read(props.cells)) end)
            else index_cells(props.cells)
        local zone = {
            owner = scope, on_step = on_step,
            on_enter = properties.callback(options.on_enter, "on_enter"),
            on_exit = properties.callback(options.on_exit, "on_exit"),
            on_arrive = properties.callback(options.on_arrive, "on_arrive"),
            matches = function(key) return read(cells)[key] == true end,
        }
        api.on_mount(function()
            local regions = zones[scope.scene] or {}
            if #regions >= 128 then fail("씬의 영역 수 한도를 초과했습니다.", 0) end
            regions[#regions + 1], zones[scope.scene] = zone, regions
            api.on_cleanup(function()
                for index, entry in regions do
                    if entry == zone then
                        for next_index = index + 1, #regions do regions[next_index - 1] = regions[next_index] end
                        regions[#regions] = nil
                        if #regions == 0 then zones[scope.scene] = nil end
                        return
                    end
                end
            end)
        end)
    end
    api.CellZone = api.component(function(props) mount_zone(props, false) end)
    api.StepZone = api.component(function(props) mount_zone(props, true) end)
end
