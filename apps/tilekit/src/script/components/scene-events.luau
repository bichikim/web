local remove, fail = table.remove, error

local function detach(items, target)
    for index, item in items do
        if item == target then remove(items, index) return end
    end
end

return function(host, api, properties, owner, invoke, enqueue, unmount_scene)
    local observers = {}
    local preparations = {}
    local unloading = {}
    local active

    function api.prepare_scene(options)
        local scene = options.scene
        local ready = properties.callback(options.on_ready, "prepare_scene의 on_ready")
        local failed = properties.callback(options.on_error, "prepare_scene의 on_error")
        if not ready then fail("prepare_scene에는 on_ready가 필요합니다.", 0) end
        local scope = owner()
        local request = {id = host.request_scene(scene), scene = scene, scope = scope, ready = ready, failed = failed}
        preparations[#preparations + 1] = request
        local function cancel()
            if request.canceled then return end
            request.canceled = true
            host.cancel_scene(request.id)
            detach(preparations, request)
            if scope.active then detach(scope.cleanups, cancel) end
        end
        request.cancel = cancel
        api.on_cleanup(cancel)
        return cancel
    end

    function api.unload_scene(scene)
        if not host.check_unload_scene(scene) then return end
        for index = #preparations, 1, -1 do
            local request = preparations[index]
            if request.scene == scene then request.cancel() end
        end
        unloading[#unloading + 1] = scene
    end

    local function collect_preparations()
        local index = 1
        while index <= #preparations do
            local request = preparations[index]
            local complete, failure = host.take_scene(request.id)
            if not complete then
                index += 1
            else
                remove(preparations, index)
                local callback = if failure then request.failed else request.ready
                enqueue(function()
                    if request.canceled then return end
                    request.cancel()
                    if not (callback and request.scope.active) then return end
                    local event = {scene = request.scene, error = failure}
                    host.seal_event(event)
                    invoke(request.scope, callback, event)
                end)
            end
        end
    end

    api.SceneEvents = api.component(function(props)
        local options = properties.raw(props)
        local enter = properties.callback(options.on_enter, "on_enter")
        local exit = properties.callback(options.on_exit, "on_exit")
        if not (enter or exit) then return end
        local scope = owner()
        local observer = {scope = scope, enter = enter, exit = exit}
        api.on_mount(function()
            observers[#observers + 1] = observer
            api.on_cleanup(function()
                for index, value in observers do
                    if value == observer then
                        for offset = index, #observers - 1 do observers[offset] = observers[offset + 1] end
                        observers[#observers] = nil
                        break
                    end
                end
            end)
        end)
    end)

    local function notify(observer, callback, previous, current)
        if not callback then return end
        local event = {scene = observer.scope.scene, from_scene = previous, to_scene = current}
        host.seal_event(event)
        enqueue(function()
            if observer.scope.active then invoke(observer.scope, callback, event) end
        end)
    end

    local function collect_observers()
        if #observers == 0 then
            active = nil
            return
        end
        local previous = active
        active = host.active_scene(previous) or previous
        for _, observer in observers do
            if observer.entered and observer.scope.scene ~= active then
                observer.entered = false
                notify(observer, observer.exit, previous, active)
            end
        end
        for _, observer in observers do
            if not observer.entered and observer.scope.scene == active then
                observer.entered = true
                notify(observer, observer.enter, if previous ~= active then previous else nil, active)
            end
        end
    end

    return function()
        if #preparations > 0 then collect_preparations() end
        collect_observers()
        if #unloading == 0 then return end
        local pending = unloading
        unloading = {}
        for _, scene in pending do
            enqueue(function()
                unmount_scene(scene)
                enqueue(function() host.unload_scene(scene) end)
            end)
        end
    end
end
