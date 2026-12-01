--!strict
return function()
    local function cell(x, z) return {x = x, y = 0, z = z} end
    local model = engine.create_box_model({
        size = {x = 0.8, y = 0.8, z = 0.8}, color = {r = 0.25, g = 0.55, b = 1},
    })
    local footprint = {cell(0, 0)}
    local offset = {x = 0.5, y = 0.4, z = 0.5}

    local Root = engine.component(function()
        local x, set_x = engine.create_signal(0)
        local replaced, set_replaced = engine.create_signal(false)
        local mounted, cleaned = {}, {}
        local function rows()
            if not replaced() then return {"kept", "old"} end
            return {if x() == 1 then "candidate" else "kept", "new"}
        end

        return {
            engine.Block({
                model = model, model_offset = offset, occupied_cells = footprint,
                cell = function() return cell(x(), 0) end,
                on_click = function()
                    if replaced() then
                        if mounted.kept ~= 1 or mounted.new ~= 1 or cleaned.old ~= 1
                            or mounted.candidate or cleaned.kept or cleaned.new then
                            incorrect_lifetimes()
                        end
                        set_x(x() - 1)
                    else
                        set_x(1)
                        set_replaced(true)
                    end
                end,
                on_blocked = function() set_x(0) end,
                children = engine.for_each(rows, function(key) return key end, function(item)
                    local id = item()
                    engine.on_mount(function()
                        mounted[id] = (mounted[id] or 0) + 1
                        engine.on_cleanup(function() cleaned[id] = (cleaned[id] or 0) + 1 end)
                    end)
                    return engine.Block({
                        model = model, model_offset = offset, occupied_cells = footprint,
                        cell = cell(if id == "old" then 2 elseif id == "new" then 3 else 0, 2),
                        on_spawn = function() end,
                    })
                end),
            }),
            engine.Block({model = model, model_offset = offset, occupied_cells = footprint, cell = cell(1, 0)}),
            engine.Camera({position = {x = 4, y = 6, z = 8}, target = {x = 0.5, y = 0, z = 1}}),
        }
    end)

    return engine.mount(Root())
end
