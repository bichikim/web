local keys = {
    ArrowUp = "up", ArrowDown = "down", ArrowLeft = "left", ArrowRight = "right",
    KeyW = "up", KeyS = "down", KeyA = "left", KeyD = "right",
}
local key_actions = {Space = "interact", Enter = "interact", KeyE = "interact", Escape = "cancel"}
local pad_keys = {[12] = "up", [13] = "down", [14] = "left", [15] = "right"}
local pad_actions = {[0] = "interact", [1] = "cancel"}

return function()
    local input = engine.input
    local held, order, standard = {}, {}, {}

    local function set_direction(source, direction)
        if held[source] == direction then return end
        for index, active in order do
            if active == source then
                for next_index = index, #order - 1 do
                    order[next_index] = order[next_index + 1]
                end
                order[#order] = nil
                break
            end
        end
        held[source] = direction
        if direction then
            order[#order + 1] = source
            input.queue_action(direction)
        end
        input.hold_action(held[order[#order]])
    end

    local function stick_direction(id)
        local x, y = input.axis(id, 0), input.axis(id, 1)
        local dx, dy = math.abs(x), math.abs(y)
        if math.max(dx, dy) < 0.45 then return nil end
        if dx > dy then return if x > 0 then "right" else "left" end
        return if y > 0 then "down" else "up"
    end

    engine.on_input(function(event)
        if event.kind == "reset" then
            held, order, standard = {}, {}, {}
            for _, pad in input.gamepads() do standard[pad.id] = pad.mapping == "standard" end
            input.hold_action(nil)
        elseif event.kind == "key" then
            if keys[event.code] then
                set_direction(event.code, if event.pressed then keys[event.code] else nil)
            elseif event.pressed and key_actions[event.code] then
                input.queue_action(key_actions[event.code])
            end
        elseif event.kind == "connected" then
            standard[event.id] = event.mapping == "standard"
        elseif event.kind == "disconnected" then
            local source = "pad:" .. event.id .. ":"
            standard[event.id] = nil
            set_direction(source .. "stick", nil)
            for button in pad_keys do set_direction(source .. button, nil) end
        elseif standard[event.id] then
            local source = "pad:" .. event.id .. ":"
            if event.kind == "axis" and event.index <= 1 then
                set_direction(source .. "stick", stick_direction(event.id))
            elseif event.kind == "button" and event.pressed_changed then
                if pad_keys[event.index] then
                    set_direction(source .. event.index, if event.pressed then pad_keys[event.index] else nil)
                elseif event.pressed and pad_actions[event.index] then
                    input.queue_action(pad_actions[event.index])
                end
            end
        end
    end)
end
