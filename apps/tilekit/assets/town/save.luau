--!strict
local version = 1

local function coordinate(value)
    return type(value) == "number" and value % 1 == 0 and math.abs(value) <= 1000000
end

local function read()
    local progress, read_error = engine.save.read()
    if not progress then return nil, read_error end
    local cell, room, coins = progress.cell, progress.room, progress.coins
    if progress.version ~= version or type(cell) ~= "table" or cell.y ~= 0
        or not coordinate(cell.x) or not coordinate(cell.z)
        or (room ~= nil and type(room) ~= "string")
        or type(coins) ~= "number" or coins < 0 or coins % 1 ~= 0
        or type(progress.lamp) ~= "boolean" then
        return nil, "저장 기록을 읽을 수 없어요."
    end
    progress.cell = {x = cell.x, y = 0, z = cell.z}
    return progress
end

local function write(progress)
    local record = {version = version}
    for key, value in progress do record[key] = value end
    return engine.save.write(record)
end

local function same_fields(before, after)
    for key, value in before do
        if key ~= "cell" and after[key] ~= value then return false end
    end
    return true
end

local function changed(before, after)
    local from, to = before.cell, after.cell
    return from.x ~= to.x or from.y ~= to.y or from.z ~= to.z
        or not same_fields(before, after) or not same_fields(after, before)
end

return {read = read, write = write, changed = changed}
