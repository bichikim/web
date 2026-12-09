local bind_controls = require("./common/controls")
return function()
    bind_controls()
    local model = engine.load_model("polyfork/ox.glb")
    local slow = {clip = model.clip("Idle"), speed = 0.01, loop = false}
    local fast = {clip = model.clip("Walk"), speed = 8, loop = false}
    local playback, set_playback = engine.create_signal("stopped")
    local canceled, block_started, block_ended, mesh_started, mesh_ended = 0, 0, 0, 0, 0
    engine.on_action(function(action)
        if action == "left" then set_playback("cancel") end
        if action == "interact" then set_playback("complete") end
    end)
    local function fast_clip()
        return if playback() == "complete" then fast else nil
    end
    local actor = engine.Block({
        model = model, occupied_cells = {{x = 0, y = 0, z = 0}},
        animation = function() return if playback() == "cancel" then slow else fast_clip() end,
        on_animation_start = function(event)
            if not event.target or event.mesh_id then invalid_block_target() end
            if event.clip == "Idle" then
                canceled += 1
                set_playback("stopped")
            else
                block_started += 1
            end
        end,
        on_animation_end = function(event)
            if event.clip ~= "Walk" or block_started ~= 1 then unexpected_block_end() end
            block_ended += 1
        end,
        children = engine.Mesh({
            model = model, offset = {x = 1.5, y = 0, z = 0}, animation = fast_clip,
            on_animation_start = function(event)
                if not event.mesh_id or not event.target or event.clip ~= "Walk" then invalid_mesh_event() end
                mesh_started += 1
            end,
            on_animation_end = function(event)
                if event.clip ~= "Walk" or mesh_started ~= 1 then unexpected_mesh_end() end
                mesh_ended += 1
            end,
        }),
    })
    local unmount = engine.mount({
        engine.Camera({position = {x = 0, y = 12, z = 40}, target = {x = 0, y = 0, z = 0}}),
        actor,
    })
    return unmount, function()
        return "취소 " .. canceled .. " · 블록 " .. block_started .. "/" .. block_ended
            .. " · Mesh " .. mesh_started .. "/" .. mesh_ended
    end
end
