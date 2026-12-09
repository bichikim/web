local kind, fail = type, error

local function unregister(screens, target)
    for index, screen in screens do
        if screen == target then
            for offset = index, #screens - 1 do screens[offset] = screens[offset + 1] end
            screens[#screens] = nil
            return
        end
    end
end

local function read(value)
    return if kind(value) == "function" then value() else value
end

local function text(value, limit, name)
    if kind(value) ~= "string" or #value > limit then
        fail(name .. "은 최대 " .. limit .. "바이트의 문자열이어야 합니다.", 0)
    end
    return value
end

local function next_button(actions, index, delta)
    for _ = 1, #actions do
        index = (index - 1 + delta) % #actions + 1
        if actions[index].enabled then return index end
    end
    return 0
end

local function selected_button(screen, body)
    local index = screen.selected()
    if index > #body.actions then index = #body.actions end
    if body.actions[index] and body.actions[index].enabled then return index end
    return next_button(body.actions, 0, 1)
end

return function(host, api, properties, owner, invoke, enqueue, render_ui, ui_callback)
    local screens = {}
    local watched = {}
    local next_id, open_order = 0, 0
    local active

    api.Screen = api.component(function(props)
        local scope = owner()
        local options = properties.raw(props)
        local on_select = properties.callback(options.on_select, "Screen의 on_select")
        local on_cancel = properties.callback(options.on_cancel, "Screen의 on_cancel")
        local on_open = properties.callback(options.on_open, "Screen의 on_open")
        local on_close = properties.callback(options.on_close, "Screen의 on_close")
        next_id += 1
        local selected, select = api.create_signal(1)
        local screen = {id = next_id, scope = scope, selected = selected, on_select = on_select, on_cancel = on_cancel,
            on_open = on_open, on_close = on_close, opened = false}
        screen.is_open = api.create_memo(function()
            local value = props.open
            local open = if value == nil then true else read(value)
            if kind(open) ~= "boolean" then fail("Screen의 open은 불리언이어야 합니다.", 0) end
            return open
        end)
        screen.body = api.create_memo(function()
            if not screen.is_open() then return nil end
            local choices = read(props.choices)
            if choices == nil then choices = {} end
            if kind(choices) ~= "table" or #choices > 8 then
                fail("Screen에는 선택지를 최대 8개 지정할 수 있습니다.", 0)
            end
            host.array(choices)
            if #choices > 0 and not properties.handler(options.on_select, "Screen의 on_select") then
                fail("Screen의 선택지에는 on_select가 필요합니다.", 0)
            end
            local actions = {}
            for index, label in choices do
                actions[index] = {enabled = true}
                if text(label, 128, "선택지") == "" then fail("Screen의 선택지 이름을 지정하세요.", 0) end
            end
            local content = render_ui(props.children, actions)
            local title = text(read(props.title), 128, "제목")
            if title == "" then fail("Screen에 제목을 지정하세요.", 0) end
            local message = read(props.text)
            local cancel
            if properties.handler(options.on_cancel, "Screen의 on_cancel") then
                cancel = read(props.cancel_label)
                cancel = text(if cancel == nil then "닫기" else cancel, 128, "닫기 버튼")
                if cancel == "" then fail("Screen의 닫기 버튼 이름을 지정하세요.", 0) end
            end
            return {
                id = screen.id, title = title, text = text(if message == nil then "" else message, 1024, "본문"),
                choices = choices, cancel = cancel, content = content, actions = actions,
            }
        end)
        screen.select = select
        api.on_mount(function()
            if #screens >= 16 then fail("Screen은 최대 16개까지 마운트할 수 있습니다.", 0) end
            screens[#screens + 1] = screen
            if on_open or on_close then watched[#watched + 1] = screen end
            api.on_cleanup(function()
                unregister(screens, screen)
                if on_open or on_close then unregister(watched, screen) end
            end)
        end)
    end)

    api.Dialogue = api.component(function(props)
        local options = properties.raw(props)
        local close = properties.callback(options.on_close, "Dialogue의 on_close")
        if not close then fail("Dialogue에는 on_close가 필요합니다.", 0) end
        local index, set_index = api.create_signal(1)
        local pages = api.create_memo(function()
            if read(props.open) == false then return nil end
            local value = read(props.pages)
            if kind(value) ~= "table" or #value < 1 or #value > 32 then
                fail("Dialogue에는 본문을 1~32개 지정하세요.", 0)
            end
            host.array(value)
            for _, page in value do
                if text(page, 1024, "대화 본문") == "" then fail("대화 본문을 지정하세요.", 0) end
            end
            return value
        end)
        local function finish(completed)
            local event = {completed = completed}
            host.seal_event(event)
            close(event)
        end
        local function more() return index() < #pages() end
        return api.Screen({
            open = function()
                local open = read(props.open)
                return open == nil or open
            end,
            title = function() return read(props.speaker) end,
            text = function() return pages()[index()] or pages()[1] end,
            choices = function() return if more() then {"다음"} else {"대화 끝"} end,
            on_select = function()
                if more() then set_index(index() + 1) else finish(true) end
            end,
            on_cancel = function() finish(false) end,
            on_close = function() set_index(1) end,
        })
    end)

    local function collect_events()
        for _, screen in watched do
            local open = screen.is_open()
            if open ~= screen.opened then
                screen.opened = open
                local callback = if open then screen.on_open else screen.on_close
                if callback then
                    local event = {screen_id = screen.id}
                    host.seal_event(event)
                    enqueue(function()
                        if screen.scope.active then invoke(screen.scope, callback, event) end
                    end)
                end
            end
        end
    end

    local function focus()
        active = nil
        for _, screen in screens do
            if screen.is_open() then
                if not screen.order then
                    open_order += 1
                    screen.order = open_order
                end
                if not active or screen.order > active.order then active = screen end
            else
                if screen.order then screen.select(1) end
                screen.order = nil
            end
        end
        return if active then active.id else 0
    end

    local function choose(index)
        if not active then return end
        local view = active.body()
        local action = view and view.actions[index]
        if action and action.enabled then
            active.select(index)
            if action.node then
                local callback = ui_callback(action.node)
                if callback then invoke(active.scope, callback) end
            else
                invoke(active.scope, active.on_select, index)
            end
        end
    end

    local function dispatch(action)
        if not active then return false end
        local view = active.body()
        local selected = if view then selected_button(active, view) else 0
        if action == "cancel" and view and view.cancel then
            invoke(active.scope, active.on_cancel)
        elseif view and selected > 0 then
            if action == "interact" then
                choose(selected)
            elseif action == "up" or action == "down" or (#view.content > 0 and (action == "left" or action == "right")) then
                local delta = if action == "up" or action == "left" then -1 else 1
                active.select(next_button(view.actions, selected, delta))
            end
        end
        return true
    end

    return {
        focus = focus, choose = choose, dispatch = dispatch,
        collect_events = collect_events,
        view = function()
            local body = if active then active.body() else nil
            return body, if body then selected_button(active, body) else 0
        end,
    }
end
