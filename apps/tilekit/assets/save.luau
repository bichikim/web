local bind_controls = require("./common/controls")
return function()
    bind_controls()
    local save = engine.save
    local function cell(x, z) return {x = x, y = 0, z = z} end
    local function on_board(coordinate)
        return type(coordinate) == "number" and coordinate % 1 == 0 and coordinate >= 0 and coordinate < 5
    end

    local position, set_position = engine.create_signal(cell(2, 2))
    local message = ""
    local function restore()
        local data, read_error = save.read()
        if data == nil then
            message = read_error or "저장 기록 없음"
        elseif type(data.cell) == "table" and on_board(data.cell.x) and on_board(data.cell.z) then
            set_position(cell(data.cell.x, data.cell.z))
            message = "불러옴"
        else
            message = "저장된 위치를 사용할 수 없습니다."
        end
    end
    restore()

    local offsets = {left = cell(-1, 0), right = cell(1, 0), up = cell(0, -1), down = cell(0, 1)}
    engine.on_action(function(action)
        if action == "interact" then
            local written, write_error = save.write({cell = position()})
            message = if written then "저장됨" else write_error
        elseif action == "cancel" then
            restore()
        else
            local offset = offsets[action]
            if offset == nil then return end
            local current = position()
            local x, z = current.x + offset.x, current.z + offset.z
            if on_board(x) and on_board(z) then
                set_position(cell(x, z))
                message = ""
            end
        end
    end)

    local ground = engine.create_box_model({size = {x = 5, y = 0.24, z = 5}, color = {r = 0.30, g = 0.44, b = 0.38}})
    local marker = engine.create_box_model({size = {x = 0.68, y = 0.8, z = 0.68}, color = {r = 0.97, g = 0.58, b = 0.18}})
    local unmount = engine.mount({
        engine.Block({cell = {x = 0, y = -1, z = 0}, occupied_size = {x = 5, y = 1, z = 5},
            model = ground, model_offset = {x = 2.5, y = 0.88, z = 2.5}}),
        engine.Block({cell = position, occupied_size = {x = 1, y = 1, z = 1},
            model = marker, model_offset = {x = 0.5, y = 0.4, z = 0.5}}),
        engine.Camera({position = {x = 2.5, y = 7, z = 7.6}, target = {x = 2.5, y = 0, z = 2.5}}),
    })
    return unmount, function()
        local current = position()
        local location = "위치 (" .. current.x .. ", " .. current.z .. ")"
        return if message == "" then location else location .. " · " .. message
    end
end
