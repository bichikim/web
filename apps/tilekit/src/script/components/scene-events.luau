return function(host, api, properties, owner, invoke, enqueue)
    local observers = {}
    local active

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

    return function()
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
end
