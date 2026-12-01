--!strict
return function()
    local function vec(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end
    local function rgb(r: number, g: number, b: number)
        return {r = r, g = g, b = b}
    end

    local sea = {color = rgb(0.19, 0.48, 0.55)}
    local sand = {
        color = rgb(0.79, 0.65, 0.40),
        edge_color = rgb(0.89, 0.79, 0.56),
        side_color = rgb(0.63, 0.48, 0.30),
    }
    local meadow = {
        color = rgb(0.44, 0.60, 0.32),
        edge_color = rgb(0.54, 0.65, 0.38),
        side_color = rgb(0.47, 0.36, 0.26),
    }
    local rock = {
        color = rgb(0.63, 0.60, 0.47),
        edge_color = rgb(0.71, 0.66, 0.52),
        side_color = rgb(0.45, 0.43, 0.36),
    }

    local function sample(x, z)
        if x < 0 or x >= 32 or z < 0 or z >= 16 then return nil end
        local dx, dz = x - 15.5, z - 7.5
        local outline = dx * dx / 197 + dz * dz / 46
        local inlet = (x - 12) ^ 2 / 10 + (z - 14) ^ 2 / 17
        if outline > 1 or inlet < 0.7 then return 0, sea end
        if outline > 0.69 or inlet < 1.2 then return 1, sand end
        local ridge = (x - 19.5) ^ 2 / 52 + (z - 6.5) ^ 2 / 12
        if ridge < 0.2 then return 4, rock end
        if ridge < 0.5 then return 3, meadow end
        if ridge < 0.95 then return 2, meadow end
        return 1, meadow
    end

    engine.mount({
        engine.ChunkGrid({cell = vec(15, 0, 8), margin = 1, build = function(chunk)
            if chunk.row ~= 0 or chunk.column < 0 or chunk.column > 1 then return nil end
            local origin = vec(chunk.x, 0, chunk.z)
            local model = engine.create_terrain_model({origin = origin, size = chunk.size, sample = sample})
            return engine.Block({cell = origin, occupied_cells = {vec(0, 0, 0)}, collidable = false, model = model})
        end}),
        engine.Camera({position = vec(25, 24, 28), target = vec(16, 1, 8), fov = 46}),
        engine.SceneEnvironment({ambient_brightness = 155, sun_time = 10.5, sun_intensity = 6300,
            sun_shadows = true, sun_shadow_distance = 42}),
    })
end
