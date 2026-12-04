local kind, fail = type, error

local function read(value)
    return if kind(value) == "function" then value() else value
end

return function(host, api)
    api.HUD = api.component(function(props)
        local view = api.create_memo(function()
            local visible = read(props.visible)
            if visible == false then return nil end
            if visible ~= nil and kind(visible) ~= "boolean" then
                fail("HUD의 visible은 불리언이어야 합니다.", 0)
            end
            local source = read(props.items)
            if source == nil then return nil end
            if kind(source) ~= "table" or #source > 8 then
                fail("HUD에는 항목을 최대 8개 지정할 수 있습니다.", 0)
            end
            host.array(source)
            if #source == 0 then return nil end
            local items = {}
            for index, item in source do
                if kind(item) ~= "table" then fail("HUD 항목은 테이블이어야 합니다.", 0) end
                local fields = {}
                for name, value in item do fields[name] = read(value) end
                items[index] = fields
            end
            local anchor = read(props.anchor)
            return {anchor = if anchor == nil then "top_left" else anchor, items = items}
        end)
        api.on_mount(function()
            local set_panel = host.create_hud_panel()
            api.on_cleanup(set_panel)
            api.create_effect(function() set_panel(view()) end)
        end)
    end)
end
