--!strict
return function(attach)
    return function(nodes, target, button, screen_position, metatable, control)
        for _, node in nodes do
            if control.stopped then
                return
            end
            local event
            local slot = node.subscriptions.head
            while slot do
                local next_slot = slot.next
                local callback = slot[1]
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
                slot = next_slot
            end
        end
    end
end
