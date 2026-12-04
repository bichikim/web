-- Trusted ownership and reactivity runtime; instantiated before the public sandbox.
local kind, fail, protect, next_key, same = type, error, pcall, next, rawequal
local remove = table.remove
return function(host, create_tree, create_tweens, create_grid, create_physics, create_screens, create_ui, create_hud, create_props, create_scene_events,
        create_chunk_grid, world_limit)
    local getters = host.weak_table()
    local dirty, effect_queue = {}, {}
    local current_scope, current_binding
    local signal_count, binding_count = 0, 0
    local effect_count, effect_runs, effect_cleanups = 0, 0, 0
    local memo_count, memo_runs, memo_reads, memo_depth = 0, 0, 0, 0
    local batch_depth = 0
    local frame_open, needs_sync, closed = false, false, false
    local full_layout, changed_layout = true, {}
    local preparing = false
    local api = {}
    local flush
    local action_listener, input_listener
    local frame = 0
    local function current_frame() return frame end

    local function limit(resource, count)
        if count > (if preparing then 256 else 128) then
            fail(resource .. " 한도를 초과했습니다.", 0)
        end
    end

    local function validate_limits()
        limit("signal", signal_count)
        limit("memo", memo_count)
        limit("반응성 바인딩", binding_count)
        limit("effect", effect_count)
    end

    local function scope(parent, detached)
        local value = {parent = parent, scene = parent and parent.scene, detached = detached,
            active = true, cleanups = {}, children = {}, mounts = {}}
        if parent and not detached then parent.children[#parent.children + 1] = value end
        return value
    end
    local app = scope(nil)
    local function owner() return current_scope or app end

    local function invoke(owner, fn, argument, constructing)
        local previous, previous_binding = current_scope, current_binding
        local previous_construction = owner.constructing
        owner.constructing = constructing == true
        current_scope, current_binding = owner, nil
        local ok, result = protect(fn, argument)
        current_scope, current_binding = previous, previous_binding
        owner.constructing = previous_construction
        if not ok then fail(result, 0) end
        return result
    end

    local function cleanup(owner, removed_from_layout)
        if not owner.active then return end
        owner.active = false
        local previous_scope, previous_binding = current_scope, current_binding
        if owner.effect_run then
            current_scope, current_binding = owner, nil
            host.begin_effect()
        end
        local first_error
        while #owner.children > 0 do
            local ok, result = protect(cleanup, owner.children[#owner.children], removed_from_layout)
            if not ok and not first_error then first_error = result end
        end
        owner.children = {}
        if owner.placement then
            local placement = owner.placement
            owner.placement = nil
            local ok, result = protect(cleanup, placement, removed_from_layout)
            if not ok and not first_error then first_error = result end
        end
        for index = #owner.cleanups, 1, -1 do
            local ok, result = protect(owner.cleanups[index])
            if not ok and not first_error then first_error = result end
        end
        owner.cleanups, owner.mounts = {}, {}
        if owner.parent and not owner.detached then
            local siblings = owner.parent.children
            if siblings[#siblings] == owner then
                siblings[#siblings] = nil
            else
                for index = 1, #siblings do
                    if siblings[index] == owner then
                        for offset = index, #siblings - 1 do siblings[offset] = siblings[offset + 1] end
                        siblings[#siblings] = nil
                        break
                    end
                end
            end
        end
        if owner.effect_run then
            host.end_effect()
            current_scope, current_binding = previous_scope, previous_binding
        end
        if owner.token and not removed_from_layout then
            needs_sync, full_layout = true, true
        end
        if first_error then fail(first_error, 0) end
    end

    local function own(dispose)
        local owner = current_scope or app
        if not owner.active then fail("종료된 컴포넌트 범위입니다.", 0) end
        owner.cleanups[#owner.cleanups + 1] = dispose
        return dispose
    end

    local chunk_queue = {}
    local function register_chunk_work(advance)
        local job = {advance = advance, queued = false}
        host.chunk_budget_in_use(true)
        local function pending(requested)
            if requested == job.queued then return end
            job.queued = requested
            if requested then
                chunk_queue[#chunk_queue + 1] = job
                if #chunk_queue == 1 then host.chunk_work_pending(true) end
            else
                for index, value in chunk_queue do
                    if value == job then
                        remove(chunk_queue, index)
                        break
                    end
                end
                if #chunk_queue == 0 then host.chunk_work_pending(false) end
            end
        end
        own(function()
            pending(false)
            host.chunk_budget_in_use(false)
        end)
        return pending
    end

    local function advance_chunk_work()
        if #chunk_queue == 0 then return end
        local allowance = host.chunk_allowance()
        if allowance == 0 then return end
        local job = remove(chunk_queue, 1)
        job.queued = false
        if #chunk_queue == 0 then host.chunk_work_pending(false) end
        job.advance(allowance)
    end

    function api.on_action(callback)
        host.lifecycle()
        if kind(callback) ~= "function" then fail("on_action에는 함수를 지정하세요.", 0) end
        if action_listener then fail("이미 게임 행동 처리기가 등록되어 있습니다.", 0) end
        local owner = current_scope or app
        own(function() action_listener = nil end)
        action_listener = function(action) invoke(owner, callback, action) end
    end

    function api.on_input(callback)
        host.lifecycle()
        if kind(callback) ~= "function" then fail("on_input에는 함수를 지정하세요.", 0) end
        if input_listener then fail("이미 장치 입력 처리기가 등록되어 있습니다.", 0) end
        local owner = current_scope or app
        own(function()
            input_listener = nil
            host.release_held_action()
        end)
        input_listener = function(event) invoke(owner, callback, event) end
    end

    local function dispose_binding(binding)
        if not binding.active then return end
        binding.active = false
        for signal in binding.dependencies do signal.subscribers[binding] = nil end
        binding.dependencies, binding.read, binding.value = {}, nil, nil
        dirty[binding] = nil
        binding_count -= 1
    end

    local function queue_effect(effect)
        if effect.queued or not effect.active then return end
        effect.queued = true
        effect_queue[#effect_queue + 1] = effect
    end

    local function disconnect(observer)
        for signal in observer.dependencies do signal.subscribers[observer] = nil end
        observer.dependencies = {}
    end

    local function track(source)
        if current_binding and current_binding.active then
            source.subscribers[current_binding] = true
            current_binding.dependencies[source] = source.version
        end
    end

    local function mark(observer)
        if not observer.active then return end
        if observer.memo then
            if observer.stale then return end
            observer.stale = true
            for subscriber in observer.subscribers do mark(subscriber) end
        elseif observer.effect then
            queue_effect(observer)
        else
            dirty[observer] = true
        end
    end

    local refresh_memo
    local function dependencies_changed(observer)
        for source, version in observer.dependencies do
            if source.memo then refresh_memo(source) end
            if source.version ~= version then return true end
        end
        return false
    end

    refresh_memo = function(memo)
        if not memo.active then fail("종료된 memo입니다.", 0) end
        if memo.computing then fail("memo 의존성 순환을 감지했습니다.", 0) end
        if not memo.stale then return end
        if memo_depth >= 32 then fail("memo 의존성 깊이를 초과했습니다.", 0) end
        memo_depth += 1
        memo.computing = true
        local ok, result = protect(function()
            if not memo.initialized or dependencies_changed(memo) then
                disconnect(memo)
                local previous_scope, previous_binding = current_scope, current_binding
                current_scope, current_binding = memo.owner, memo
                memo_runs += 1
                host.begin_read()
                local success, value = protect(memo.compute)
                host.end_read()
                current_scope, current_binding = previous_scope, previous_binding
                if not success then fail(value, 0) end
                if not memo.initialized or value ~= memo.identity then
                    local snapshot = host.copy(value, memo.prop == true)
                    memo.value, memo.identity = snapshot, value
                    memo.version += 1
                end
                memo.initialized = true
            end
            memo.stale = false
        end)
        memo.computing = false
        memo_depth -= 1
        if not ok then fail(result, 0) end
    end

    local function create_memo(compute, prop)
        host.lifecycle()
        if kind(compute) ~= "function" then fail("memo 본문은 함수여야 합니다.", 0) end
        local owner = current_scope or app
        if not owner.active then fail("종료된 컴포넌트 범위입니다.", 0) end
        limit("memo", memo_count + 1)
        memo_count += 1
        local memo = {
            owner = owner, compute = compute, dependencies = {}, subscribers = {},
            active = true, memo = true, stale = true, version = 0, prop = prop,
        }
        own(function()
            if not memo.active then return end
            memo.active = false
            memo_count -= 1
            disconnect(memo)
            for subscriber in memo.subscribers do subscriber.dependencies[memo] = nil end
            memo.subscribers, memo.compute, memo.value, memo.identity = {}, nil, nil, nil
            memo.owner = nil
        end)
        if not prop then refresh_memo(memo) end
        local function get()
            memo_reads += 1
            refresh_memo(memo)
            track(memo)
            return memo.value
        end
        getters[get] = true
        return get
    end

    function api.create_memo(compute)
        return create_memo(compute)
    end

    local function run_effect(effect)
        disconnect(effect)
        if effect.scope then cleanup(effect.scope) end
        if not effect.active or not effect.owner.active then return end
        local owner = scope(effect.owner)
        owner.effect_run = true
        owner.effect = effect
        effect.scope = owner
        local previous_scope, previous_binding = current_scope, current_binding
        current_scope, current_binding = owner, effect
        effect_runs += 1
        host.begin_effect()
        local ok, result = protect(effect.run)
        host.end_effect()
        current_scope, current_binding = previous_scope, previous_binding
        if not ok then fail(result, 0) end
        effect.initialized = true
    end

    function api.create_effect(run)
        host.lifecycle()
        if kind(run) ~= "function" then fail("effect 본문은 함수여야 합니다.", 0) end
        local owner = current_scope or app
        if not owner.active then fail("종료된 컴포넌트 범위입니다.", 0) end
        limit("effect", effect_count + 1)
        effect_count += 1
        local effect = {owner = owner, run = run, dependencies = {}, active = true, effect = true}
        local function dispose()
            if not effect.active then return end
            effect.active = false
            effect_count -= 1
            disconnect(effect)
            effect.run, effect.owner = nil, nil
            if owner.active then
                for index = 1, #owner.cleanups do
                    if owner.cleanups[index] == dispose then
                        for offset = index, #owner.cleanups - 1 do
                            owner.cleanups[offset] = owner.cleanups[offset + 1]
                        end
                        owner.cleanups[#owner.cleanups] = nil
                        break
                    end
                end
            end
            local previous = effect.scope
            effect.scope = nil
            if previous then cleanup(previous) end
        end
        own(dispose)
        queue_effect(effect)
        return function()
            if not effect.active then return end
            host.lifecycle(true)
            dispose()
        end
    end

    local function finish_untrack(previous, ok, ...)
        current_binding = previous
        if not ok then fail((...), 0) end
        return ...
    end

    function api.untrack(run)
        if kind(run) ~= "function" then fail("untrack 본문은 함수여야 합니다.", 0) end
        local previous = current_binding
        current_binding = nil
        return finish_untrack(previous, protect(run))
    end

    local function finish_batch(ok, ...)
        batch_depth -= 1
        if not ok then fail((...), 0) end
        return ...
    end

    function api.batch(run)
        host.lifecycle()
        if kind(run) ~= "function" then fail("batch 본문은 함수여야 합니다.", 0) end
        batch_depth += 1
        return finish_batch(protect(run))
    end

    local function evaluate(binding)
        for signal in binding.dependencies do signal.subscribers[binding] = nil end
        binding.dependencies = {}
        local previous_scope, previous_binding = current_scope, current_binding
        current_scope, current_binding = binding.owner, binding
        host.begin_read()
        local ok, value = protect(binding.read)
        host.end_read()
        current_scope, current_binding = previous_scope, previous_binding
        if not ok then fail(value, 0) end
        if kind(value) == "table" or not same(binding.value, value) then
            if binding.layout_item then
                changed_layout[binding.layout_item] = true
            else
                full_layout = true
            end
            needs_sync = true
        end
        binding.value = value
        dirty[binding] = nil
    end

    local function binding(value)
        if kind(value) ~= "function" then return {value = value} end
        limit("반응성 바인딩", binding_count + 1)
        binding_count += 1
        local result = {owner = current_scope, read = value, dependencies = {}, active = true}
        own(function() dispose_binding(result) end)
        evaluate(result)
        return result
    end

    function api.create_signal(initial)
        host.check()
        limit("signal", signal_count + 1)
        signal_count += 1
        local signal = {value = host.copy(initial, false), version = 0, active = true, subscribers = {}}
        local function get()
            if not signal.active then fail("종료된 signal입니다.", 0) end
            track(signal)
            return signal.value
        end
        getters[get] = true
        own(function()
            if not signal.active then return end
            signal.active = false
            for subscriber in signal.subscribers do
                subscriber.dependencies[signal] = nil
            end
            signal.subscribers, signal.value = {}, nil
            signal_count -= 1
        end)
        local function set(value)
            host.check()
            if not signal.active then fail("종료된 signal입니다.", 0) end
            if kind(value) == "function" then
                host.begin_read()
                local ok, result = protect(value, signal.value)
                host.end_read()
                if not ok then fail(result, 0) end
                value = result
            end
            value = host.copy(value, false)
            if value == signal.value then return end
            signal.value = value
            signal.version += 1
            for subscriber in signal.subscribers do mark(subscriber) end
        end
        return get, set
    end

    function api.on_cleanup(fn)
        if kind(fn) ~= "function" then fail("cleanup은 함수여야 합니다.", 0) end
        host.lifecycle()
        if current_scope and current_scope.effect_run then
            return own(function()
                effect_cleanups += 1
                fn()
            end)
        end
        return own(fn)
    end

    function api.on_mount(fn)
        host.check()
        if not current_scope or not current_scope.active or not current_scope.constructing or kind(fn) ~= "function" then
            fail("on_mount는 컴포넌트 본문에서 등록하세요.", 0)
        end
        current_scope.mounts[#current_scope.mounts + 1] = fn
    end

    local props = create_props(host, api, function(getter) return create_memo(getter, true) end)
    local tree = create_tree(host, props, {
        api = api, getters = getters, scope = scope, invoke = invoke, cleanup = cleanup, own = own,
        binding = binding, evaluate = evaluate, dependencies_changed = dependencies_changed,
        track = track, mark = mark,
        prepare = function(value) preparing = value end,
        limit = limit, validate_limits = validate_limits,
        has_dirty = function() return next_key(dirty) ~= nil end,
        synchronized = function()
            needs_sync, full_layout, changed_layout = false, false, {}
        end,
        layout_changes = function() return full_layout, changed_layout end,
        owner = function() return current_scope or app end,
        request_sync = function() needs_sync, full_layout = true, true end,
        request_mount = function()
            needs_sync, full_layout = true, true
            if batch_depth == 0 and not frame_open then flush(false) end
        end,
        check_open = function()
            if closed then fail("컴포넌트 실행기가 종료됐습니다.", 0) end
        end,
    })
    local sync = tree.sync
    local physics = create_physics(host, api, props, tree, current_frame, owner, invoke)
    local events = {}
    local function enqueue(run)
        if #events >= 128 then fail("프레임의 이벤트 한도를 초과했습니다.", 0) end
        events[#events + 1] = run
    end
    local ui, render_ui, ui_callback = create_ui(host, props)
    api.UI = ui
    local screens = create_screens(host, api, props, owner, invoke, enqueue, render_ui, ui_callback)
    create_hud(host, api)
    local collect_scene_events = create_scene_events(host, api, props, owner, invoke, enqueue, tree.unmount_scene)
    local flushing = false
    local function status()
        host.status(tree.runs(), signal_count, binding_count, effect_count, effect_runs, effect_cleanups,
            memo_count, memo_runs, memo_reads)
        tree.status()
    end

    local function pending_ancestor(effect)
        local owner = effect.owner
        while owner do
            if owner.effect and owner.effect.active and owner.effect.queued then return true end
            owner = owner.parent
        end
        return false
    end

    flush = function(include_effects)
        if closed or flushing then return end
        local advance_chunks = frame_open and include_effects ~= false
        frame_open = false
        flushing = true
        local ok, result = protect(function()
            if advance_chunks then advance_chunk_work() end
            local rounds = 0
            local previous_collisions
            local check_events = true
            while check_events or needs_sync or next_key(dirty) ~= nil or physics.has_events() or #events > 0
                or (include_effects ~= false and #effect_queue > 0) do
                check_events = false
                rounds += 1
                if rounds > 64 then fail("반응성 갱신 한도를 초과했습니다.", 0) end
                local pending = dirty
                dirty = {}
                for item in pending do
                    if item.active and item.owner.active and dependencies_changed(item) then evaluate(item) end
                end
                if needs_sync then previous_collisions = sync(previous_collisions) end
                if not needs_sync and next_key(dirty) == nil and tree.dispatch_pushes() then
                    check_events = true
                end
                if not needs_sync and next_key(dirty) == nil then
                    collect_scene_events()
                    screens.collect_events()
                    local queued = events
                    if #queued > 0 then
                        events = {}
                        check_events = true
                        for _, run in queued do run() end
                    end
                    if physics.has_events() then
                        physics.dispatch_events()
                        check_events = true
                    end
                end
                if include_effects ~= false and not needs_sync and next_key(dirty) == nil then
                    local pending_effects = effect_queue
                    effect_queue = {}
                    for _, effect in pending_effects do
                        if effect.active and effect.owner.active and pending_ancestor(effect) then
                            effect_queue[#effect_queue + 1] = effect
                        else
                            effect.queued = false
                            if effect.active and effect.owner.active
                                and (not effect.initialized or dependencies_changed(effect)) then
                                run_effect(effect)
                            end
                        end
                    end
                end
            end
        end)
        flushing = false
        preparing = false
        status()
        if not ok then fail(result, 0) end
    end

    local function close()
        if closed then return end
        closed = true
        local ok, result = protect(cleanup, app)
        tree.clear()
        physics.clear_events()
        dirty, effect_queue, events = {}, {}, {}
        status()
        if not ok then fail(result, 0) end
    end

    local function begin_frame()
        frame += 1
        frame_open = true
    end
    local tick_tweens, create_tween = create_tweens(host, api, own, owner, invoke)
    create_grid(host, api, props, owner, invoke, tree, create_tween, current_frame, enqueue, world_limit)
    create_chunk_grid(host, api, world_limit, register_chunk_work)
    local function dispatch_action(action, choice)
        if choice then
            screens.choose(choice)
        elseif not screens.dispatch(action) and action_listener then
            action_listener(action)
        end
    end
    local function dispatch_input(event)
        if input_listener then input_listener(event) end
    end
    local function tick_motion(seconds)
        tick_tweens(seconds)
        physics.tick(seconds)
    end
    return api, flush, close, begin_frame, tick_motion, dispatch_action, dispatch_input,
        screens.focus, screens.view, tree.animation_handler
end
