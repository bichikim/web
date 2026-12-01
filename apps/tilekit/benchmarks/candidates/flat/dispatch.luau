--!strict
return function(attach)
    return function(entries, target, button, screen_position, metatable, control)
        local current_node
        local event
        for index = 1, #entries, 2 do
            local node = entries[index]
            if current_node ~= node then
                if control.stopped then
                    return
                end
                current_node = node
                event = nil
            end
            local callback = entries[index + 1][1]
            if callback then
                if not event then
                    event = attach({
                        target = target,
                        current_target = node.current_target,
                        button = button,
                        screen_position = screen_position,
                    }, metatable)
                end
                control.active = event
                callback(event)
                control.active = nil
            end
        end
    end
end
