local kind, fail, next_key, argument = type, error, next, select

return function(host, api, create_prop)
    local fields, views, snapshots = host.weak_table(), host.weak_table(), host.weak_table()

    local function read(value)
        return if fields[value] then value() else value
    end

    local function raw(values)
        if kind(values) ~= "table" then fail("props는 객체여야 합니다.", 0) end
        if snapshots[values] then return values end
        return views[values] or host.copy(values, true)
    end

    local function live_view(source)
        local function index(_, key)
            return read(source[key])
        end
        local function iterate(_, previous)
            local key, value = next_key(source, previous)
            return key, read(value)
        end
        local object = host.props_view(index, function() return iterate end)
        views[object] = source
        return object
    end

    local function view(values)
        if views[values] or snapshots[values] then return values end
        local source = raw(values)
        for _, value in source do
            if fields[value] then return live_view(source) end
        end
        snapshots[source] = true
        return source
    end

    function api.prop(getter)
        if kind(getter) ~= "function" then fail("prop에는 값을 읽는 함수를 지정하세요.", 0) end
        local value = create_prop(getter)
        fields[value] = true
        return value
    end

    local function with_fallback(field, fallback)
        local function get()
            local value = field()
            return if value == nil then read(fallback) else value
        end
        fields[get] = true
        return get
    end

    function api.merge_props(...)
        local merged = {}
        for index = 1, argument("#", ...) do
            local source = raw((argument(index, ...)))
            for key, value in source do
                local fallback = merged[key]
                merged[key] = if fields[value] and fallback ~= nil
                    then with_fallback(value, fallback) else value
            end
        end
        return view(merged)
    end

    local function check_callback(value, name)
        if value ~= nil and kind(value) ~= "function" then fail(name .. "는 함수여야 합니다.", 0) end
        return value
    end

    local function handler(value, name)
        return check_callback(read(value), name)
    end

    local function callback(value, name)
        if not fields[value] then return check_callback(value, name) end
        return function(event)
            local fn = handler(value, name)
            if fn then return fn(event) end
        end
    end

    return {
        raw = raw, view = view, callback = callback, handler = handler, check_callback = check_callback,
        is_field = function(value) return fields[value] == true end,
    }
end
