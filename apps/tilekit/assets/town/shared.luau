--!strict
local function vec(x: number, y: number, z: number)
    return {x = x, y = y, z = z}
end
local function color(r: number, g: number, b: number)
    return {r = r, g = g, b = b}
end

local function voxel(name: string)
    return engine.load_model("voxel/town/" .. name .. ".glb")
end

local function character(name: string)
    return {body = voxel(name), arm = voxel(name .. "-arm"), distant = voxel(name .. "-distant")}
end

local function cells(width: number, depth: number)
    local result = {}
    for z = 0, depth - 1 do
        for x = 0, width - 1 do result[#result + 1] = vec(x, 0, z) end
    end
    return result
end
local single = cells(1, 1)

return {vec = vec, color = color, voxel = voxel, character = character, cells = cells, single = single}
