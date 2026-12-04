--!strict
return function()
    local function position(x: number, y: number, z: number)
        return {x = x, y = y, z = z}
    end
    local function color(r: number, g: number, b: number)
        return {r = r, g = g, b = b}
    end
    local night, set_night = engine.create_signal(false)
    local ground = engine.create_box_model({size = position(4.8, 0.16, 2.5), color = color(0.40, 0.44, 0.43)})
    local function show_model(resolution: number, x: number)
        return engine.Block({
            cell = position(x, 0, 0),
            occupied_cells = {position(0, 0, 0)},
            model = engine.load_model("voxel/vending-" .. resolution .. ".glb"),
            model_offset = position(0.5, 0, 0.5),
            on_click = function() set_night(not night()) end,
        })
    end
    local stop = engine.mount({
        show_model(32, 0),
        show_model(64, 1),
        show_model(96, 2),
        engine.Block({
            cell = position(0, -1, 0),
            occupied_cells = {position(0, 0, 0), position(1, 0, 0), position(2, 0, 0)},
            model = ground,
            model_offset = position(1.5, 0.92, 0.45),
        }),
        engine.Camera({position = position(1.5, 2.0, 4.4), target = position(1.5, 0.61, 0.45), fov = 36}),
        engine.SceneEnvironment({
            ambient_color = function() return if night() then color(0.50, 0.64, 1) else color(1, 0.94, 0.84) end,
            ambient_brightness = function() return if night() then 28 else 100 end,
            sun_intensity = function() return if night() then 350 else 7800 end,
            sun_shadows = true,
            fog = function()
                return if night() then {color = color(0.08, 0.12, 0.20), density = 0.095}
                    else {color = color(0.34, 0.43, 0.52), density = 0.025}
            end,
        }),
        engine.PointLight({
            position = position(1.50, 1.7, 0.96),
            color = color(0.55, 0.74, 1),
            range = 5,
            intensity = function() return if night() then 14000 else 3500 end,
        }),
        engine.SpotLight({
            position = position(0.42, 2.58, 2.0),
            target = function() return if night() then position(1.65, 0.60, 0.5) else position(0.53, 0.62, 0.5) end,
            color = color(1, 0.71, 0.42),
            range = 6, inner_angle = 17, outer_angle = 28,
            intensity = function() return if night() then 55000 else 14000 end,
            shadows = true,
        }),
    })
    return stop, function()
        return if night() then "밤" else "낮"
    end
end
