local sort = table.sort

local function key(chunk)
    return chunk.column .. "/" .. chunk.row
end

local function ordered(a, b)
    return a.row < b.row or (a.row == b.row and a.column < b.column)
end

local function gap(value, start, size)
    if value < start then return start - value end
    local last = start + size - 1
    return if value > last then value - last else 0
end

local function distance(cell, x, z, size)
    local dx, dz = gap(cell.x, x, size), gap(cell.z, z, size)
    return if dx > dz then dx else dz
end

local function sign(value)
    return if value < 0 then -1 elseif value > 0 then 1 else 0
end

return function(host, api, world_limit, register_work)
    api.ChunkGrid = api.component(function(props)
        local size = if props.size == nil then 16 else props.size
        if type(size) ~= "number" or size % 1 ~= 0 or size <= 0 or size > world_limit then
            error("청크 크기는 유효한 양의 정수여야 합니다.", 0)
        end
        local margin = if props.margin == nil then (size * 3) // 4 else props.margin
        if type(margin) ~= "number" or margin % 1 ~= 0 or margin < 0 or margin >= size then
            error("청크 크기와 여유 범위는 유효한 정수여야 합니다.", 0)
        end
        local origin = host.grid_cell(props.origin or {x = 0, y = 0, z = 0})
        local build = props.build
        if type(build) ~= "function" then error("ChunkGrid에는 build 함수가 필요합니다.", 0) end

        local prefetch = if margin + 2 < size then margin + 2 else size - 1
        local previous_cell, facing_x, facing_z = nil, 0, 0
        local resident, count, published = {}, 0, {}
        local revision, bump = api.create_signal(0)
        local allowance = 0
        local set_pending = register_work(function(available)
            allowance = available
            bump(revision() + 1)
        end)

        local function build_window(cell, column, row)
            local wanted, candidates = {}, {}
            for near_row = row - 1, row + 1 do
                local z = origin.z + near_row * size
                for near_column = column - 1, column + 1 do
                    local x = origin.x + near_column * size
                    local separation = distance(cell, x, z, size)
                    if separation <= prefetch
                        and x >= -world_limit and x + size - 1 <= world_limit
                        and z >= -world_limit and z + size - 1 <= world_limit then
                        local id = near_column .. "/" .. near_row
                        local chunk = resident[id] or {column = near_column, row = near_row, x = x, z = z, size = size}
                        wanted[id] = chunk
                        if resident[id] == nil then
                            candidates[#candidates + 1] = {
                                key = id, chunk = chunk, distance = separation,
                                ahead = (near_column - column) * facing_x + (near_row - row) * facing_z,
                            }
                        end
                    end
                end
            end
            return wanted, candidates
        end

        local active = api.create_memo(function()
            revision()
            local credits = allowance
            allowance = 0
            local value = props.cell
            local cell = host.grid_cell(if type(value) == "function" then value() else value)
            local jumped = previous_cell == nil
            if previous_cell then
                local dx, dz = cell.x - previous_cell.x, cell.z - previous_cell.z
                jumped = dx < -size or dx > size or dz < -size or dz > size
                if dx ~= 0 or dz ~= 0 then facing_x, facing_z = sign(dx), sign(dz) end
            end
            previous_cell = cell

            local column, row = (cell.x - origin.x) // size, (cell.z - origin.z) // size
            local wanted, candidates = build_window(cell, column, row)
            local changed = false
            if jumped then
                local immediate, optional = {}, false
                count = 0
                for id, chunk in wanted do
                    if resident[id] or distance(cell, chunk.x, chunk.z, size) <= margin then
                        immediate[id] = chunk
                        count += 1
                    else
                        optional = true
                    end
                end
                resident, changed = immediate, true
                set_pending(optional)
            else
                local retiring = {}
                for id, chunk in resident do
                    if wanted[id] == nil then retiring[#retiring + 1] = {key = id, chunk = chunk} end
                end
                if #retiring > 1 then
                    sort(retiring, function(a, b)
                        local first = distance(cell, a.chunk.x, a.chunk.z, size)
                        local second = distance(cell, b.chunk.x, b.chunk.z, size)
                        return if first == second then ordered(a.chunk, b.chunk) else first > second
                    end)
                end
                local retire_index = 1
                local function retire()
                    resident[retiring[retire_index].key] = nil
                    retire_index += 1
                    count -= 1
                    changed = true
                end
                local function add(candidate)
                    if count == 9 then retire() end
                    resident[candidate.key] = candidate.chunk
                    count += 1
                    changed = true
                end

                local missing = 0
                local required_changed = false
                for _, candidate in candidates do
                    if candidate.distance <= margin then
                        add(candidate)
                        required_changed = true
                    else
                        missing += 1
                    end
                end

                -- A required update already spends this frame's allowance for structural work.
                if not required_changed and credits > 0 then
                    sort(candidates, function(a, b)
                        if a.ahead ~= b.ahead then return a.ahead > b.ahead end
                        if a.distance ~= b.distance then return a.distance < b.distance end
                        return ordered(a.chunk, b.chunk)
                    end)
                    for _, candidate in candidates do
                        if credits > 0 and resident[candidate.key] == nil then
                            add(candidate)
                            credits -= 1
                            missing -= 1
                        end
                    end
                    while credits > 0 and retire_index <= #retiring do
                        retire()
                        credits -= 1
                    end
                end
                set_pending(missing > 0 or retire_index <= #retiring)
            end

            if changed then
                published = {}
                for _, chunk in resident do published[#published + 1] = chunk end
                sort(published, ordered)
            end
            return published
        end)
        local count_mount = host.preview_chunk_counter()
        local function build_chunk(chunk)
            if count_mount then
                api.on_mount(function()
                    count_mount(true)
                    api.on_cleanup(function() count_mount(false) end)
                end)
            end
            return host.copy(build(chunk()), true)
        end
        return api.for_each(active, key, build_chunk)
    end)
end
