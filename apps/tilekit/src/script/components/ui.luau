local kind, fail = type, error

local function read(value)
    return if kind(value) == "function" then value() else value
end

local function flag(value, default)
    value = read(value)
    if value == nil then return default end
    if kind(value) ~= "boolean" then fail("UI visible과 disabled는 불리언이어야 합니다.", 0) end
    return value
end

local function text(value, limit)
    value = read(value)
    if kind(value) ~= "string" or #value > limit then fail("UI 문구의 형식이나 길이가 잘못됐습니다.", 0) end
    return value
end

return function(host, properties)
    local declarations = host.weak_table()
    local api, next_id = {}, 0

    local function declare(name, fields)
        api[name] = function(props)
            local options = properties.raw(props)
            for key in options do
                if key ~= "visible" and not fields[key] then fail("알 수 없는 UI 속성입니다: " .. key, 0) end
            end
            local token = host.token()
            next_id += 1
            declarations[token] = {name = name, options = options, id = next_id}
            return token
        end
    end

    declare("Text", {text = true})
    declare("Button", {label = true, on_click = true, disabled = true})
    declare("Meter", {label = true, value = true, max = true})
    for _, name in {"Row", "Column", "List"} do declare(name, {children = true}) end
    host.seal_event(api)

    local render_children
    local function render(token, state, depth)
        state.remaining -= 1
        if state.remaining < 0 or depth > 8 then fail("Screen UI는 최대 64개 노드와 8단계 깊이를 지원합니다.", 0) end
        local node = declarations[token]
        if not node then fail("Screen 자식에는 engine.UI 선언을 전달하세요.", 0) end
        if state.seen[token] then fail("같은 UI 선언을 한 Screen에 두 번 배치할 수 없습니다.", 0) end
        state.seen[token] = true
        local name, options = node.name, node.options
        if not flag(options.visible, true) then return nil end
        if name == "Text" then
            return {kind = name, id = node.id, text = text(options.text, 1024)}
        end
        if name == "Button" then
            if #state.actions >= 32 then fail("Screen에는 최대 32개의 버튼을 배치할 수 있습니다.", 0) end
            local label = text(options.label, 128)
            local callback = properties.handler(options.on_click, "UI.Button의 on_click")
            if label == "" or not callback then fail("UI.Button에는 label과 on_click이 필요합니다.", 0) end
            local disabled = flag(options.disabled, false)
            local index = #state.actions + 1
            state.actions[index] = {node = token, enabled = not disabled}
            return {kind = name, id = node.id, label = label, index = index, disabled = disabled}
        end
        if name == "Meter" then
            local label, value, max = text(options.label, 128), read(options.value), read(options.max)
            if label == "" or kind(value) ~= "number" or kind(max) ~= "number"
                or not (max > 0 and max - max == 0 and value >= 0 and value <= max) then
                fail("UI.Meter에는 이름과 0~max 사이의 값이 필요합니다.", 0)
            end
            return {kind = name, id = node.id, label = label, value = value, max = max}
        end
        return {kind = name, id = node.id, children = render_children(options.children, state, depth + 1)}
    end

    function render_children(source, state, depth)
        source = read(source)
        if source == nil then return {} end
        if kind(source) ~= "table" then fail("UI children에는 선언 배열을 전달하세요.", 0) end
        host.array(source)
        local children = {}
        for _, token in source do
            local node = render(token, state, depth)
            if node then children[#children + 1] = node end
        end
        return children
    end

    local function content(children, actions)
        return render_children(children, {remaining = 64, actions = actions, seen = {}}, 1)
    end
    return api, content, function(token)
        return properties.handler(declarations[token].options.on_click, "UI.Button의 on_click")
    end
end
