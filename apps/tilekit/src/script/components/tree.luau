-- Trusted declaration and placement runtime; instantiated before the public sandbox.
local kind, fail, protect = type, error, pcall
local sort, frozen = table.sort, table.isfrozen
return function(host, props, core)
    local records = host.weak_table()
    local mounted, roots, lists = {}, {}, {}
    local empty_children = {}
    local by_block = {}
    local interactions = {}
    local animations = {}
    local component_runs, list_count, entry_count = 0, 0, 0
    local spawn_count, spawn_runs, spawn_cleanups = 0, 0, 0
    local api, getters = core.api, core.getters
    local scope, invoke, cleanup, own = core.scope, core.invoke, core.cleanup, core.own
    local binding, evaluate = core.binding, core.evaluate
    local dependencies_changed, track, mark = core.dependencies_changed, core.track, core.mark

    local function interact(event)
        local target = interactions[event.target]
        if not target or not target.scope.active then return false end
        local callback = props.handler(records[target.token].interact, "on_interact")
        if not callback then return false end
        event.scene = event.scene or target.scene
        host.seal_event(event)
        invoke(target.scope, callback, event)
        return true
    end

    function api.interact(target, data)
        local event = host.interaction_event(target, data)
        return event ~= nil and interact(event)
    end

    function api.component(body)
        if kind(body) ~= "function" then fail("component 본문은 함수여야 합니다.", 0) end
        return function(values)
            local properties = props.view(if values == nil then {} else values)
            local token = host.token()
            records[token] = {kind = "component", body = body, props = properties}
            return token
        end
    end

    function api.for_each(items, key, render)
        if kind(items) ~= "table" and kind(items) ~= "function" then
            fail("목록 입력은 배열 또는 accessor여야 합니다.", 0)
        end
        if kind(key) ~= "function" or kind(render) ~= "function" then
            fail("목록 key·render는 함수여야 합니다.", 0)
        end
        local token = host.token()
        records[token] = {kind = "list", items = host.copy(items, true), key = key, render = render}
        return token
    end

    function api.when(condition, children)
        if kind(condition) ~= "boolean" and kind(condition) ~= "function" then
            fail("when 조건은 boolean 또는 accessor여야 합니다.", 0)
        end
        if kind(children) == "function" then fail("when 자식에는 선언을 전달하세요.", 0) end
        local token = host.token()
        records[token] = {kind = "when", condition = condition, children = host.copy(children, true)}
        return token
    end

    local function entry_source(initial)
        local source = {value = initial, version = 0, active = true, subscribers = {}}
        own(function()
            source.active = false
            for subscriber in source.subscribers do subscriber.dependencies[source] = nil end
            source.subscribers, source.value = {}, nil
        end)
        local function get()
            if not source.active then fail("제거된 목록 항목입니다.", 0) end
            track(source)
            return source.value
        end
        getters[get] = true
        return source, get
    end

    local function update_entry(source, value)
        if source.value == value then return end
        source.value = value
        source.version += 1
        for subscriber in source.subscribers do mark(subscriber) end
    end

    local function list_plan(record)
        local values = if kind(record.items) == "function" then record.items() else record.items
        values = host.copy(values, false)
        host.array(values)
        local output, seen = {}, {}
        for index = 1, #values do
            local key = record.key(values[index])
            if not ((kind(key) == "string" and #key > 0 and #key <= 128)
                or (kind(key) == "number" and key % 1 == 0
                    and key >= -9007199254740991 and key <= 9007199254740991)) then
                fail("목록 키는 128바이트 이내 문자열 또는 유한한 정수여야 합니다.", 0)
            end
            if seen[key] then fail("목록 키가 중복됐습니다.", 0) end
            seen[key] = true
            output[index] = {key = key, value = values[index], index = index}
        end
        return output
    end

    local function reconcile_list(item, record)
        local plan = item.list_binding.value
        if item.list_plan == plan then return end
        local ordered, children = {}, {}
        for index, value in plan do
            local entry = item.entries[value.key]
            if entry then
                if entry.scope then
                    update_entry(entry.data_source, value.value)
                    update_entry(entry.index_source, index)
                else
                    entry.value, entry.index = value.value, index
                end
            else
                entry = {key = value.key, value = value.value, index = index, token = host.token()}
                records[entry.token] = {kind = "entry", entry = entry, render = record.render, list = item}
                item.entries[value.key] = entry
            end
            ordered[index], children[index] = entry, entry.token
        end
        item.ordered, item.output, item.list_plan = ordered, children, plan
    end

    local function read(value) return if kind(value) == "function" then value() else value end
    local function default_prop(value, fallback)
        if props.is_field(value) then
            return function()
                local current = value()
                return if current == nil then fallback else current
            end
        end
        return if value == nil then fallback else value
    end
    local function check_children(children)
        if kind(children) == "function" and not (getters[children] or props.is_field(children)) then
            fail("반응형 자식 배열에는 signal·memo·prop 참조를 전달하세요.", 0)
        end
    end
    local function animation_callbacks(record, options)
        record.animation_start = props.callback(options.on_animation_start, "on_animation_start")
        record.animation_end = props.callback(options.on_animation_end, "on_animation_end")
        return record
    end
    local function track_animation(item, record)
        if not (record.animation_start or record.animation_end) then return end
        local id = if item.block then item.block.id else host.node_id(item.node)
        animations[id] = item
        item.scope.cleanups[#item.scope.cleanups + 1] = function() animations[id] = nil end
    end
    local function animation_handler(id, started)
        local item = animations[id]
        if not item or not item.scope.active then return nil end
        local record = records[item.token]
        local callback
        if started then callback = record.animation_start else callback = record.animation_end end
        if not callback then return nil end
        return function(clip)
            local event = {clip = clip, target = item.block or item.parent_block,
                mesh_id = if item.node then id else nil}
            host.seal_event(event)
            invoke(item.scope, callback, event)
        end
    end

    local function scene_node(node_kind, options)
        if kind(options) ~= "table" then fail("씬 노드 옵션은 객체여야 합니다.", 0) end
        options = props.raw(options)
        host.node_options(node_kind, options)
        local token = host.token()
        local record = animation_callbacks({kind = "scene_node", node_kind = node_kind, options = options}, options)
        if record.animation_start or record.animation_end then
            local bound = {}
            for key, value in options do
                if key ~= "on_animation_start" and key ~= "on_animation_end" then bound[key] = value end
            end
            record.options = bound
        end
        records[token] = record
        return token
    end
    function api.point_light(options) return scene_node("light", options) end
    function api.camera(options) return scene_node("camera", options) end

    local function declare_block(model, options, children, continuous)
        if kind(options) ~= "table" then fail("블록 옵션은 객체여야 합니다.", 0) end
        options = props.raw(options)
        check_children(children)
        local spawn = props.callback(options.on_spawn, "on_spawn")
        local blocked = props.callback(options.on_blocked, "on_blocked")
        local pushed = props.callback(options.on_push, "on_push")
        local interact = props.check_callback(options.on_interact, "on_interact")
        model = host.copy(model, true)
        local collidable = options.collidable
        local dynamic = kind(model) == "function" or props.is_field(options.occupied_cells)
            or props.is_field(options.occupied_size) or props.is_field(options.occupied_regions)
            or kind(collidable) == "function"
        local visual_options = {"model_offset", "model_scale", "model_rotation", "animation"}
        for _, key in visual_options do
            if kind(options[key]) == "function" then dynamic = true end
        end
        local function definition()
            local values = {}
            for key, value in options do values[key] = value end
            for _, key in visual_options do values[key] = read(options[key]) end
            if props.is_field(values.occupied_cells) then values.occupied_cells = values.occupied_cells() end
            if props.is_field(values.occupied_size) then values.occupied_size = values.occupied_size() end
            if props.is_field(values.occupied_regions) then values.occupied_regions = values.occupied_regions() end
            if collidable ~= nil then
                local value = read(collidable)
                if kind(value) ~= "boolean" then fail("collidable은 boolean이어야 합니다.", 0) end
                values.collidable = value
            end
            return host.definition(read(model), values)
        end
        local token = host.token()
        records[token] = animation_callbacks({
            kind = "block", definition = if dynamic then definition else definition(), continuous = continuous,
            cell = default_prop(options.cell or nil, {x = 0, y = 0, z = 0}), color = options.color,
            placed = default_prop(options.placed, true),
            click = options.on_click, spawn = spawn, blocked = blocked, interact = interact, pushed = pushed,
            children = host.copy(children, true),
        }, options)
        return token
    end

    function api.block(model, options, children)
        return declare_block(model, options, children, false)
    end

    function api.block_component(model, defaults)
        if defaults ~= nil and kind(defaults) ~= "table" then
            fail("블록 기본값은 객체여야 합니다.", 0)
        end
        defaults = props.view(defaults or {})
        return api.component(function(values)
            local merged = props.raw(api.merge_props(defaults, values))
            local options = {}
            for key, value in merged do
                if key ~= "children" then options[key] = value end
            end
            return api.block(model, options, merged.children)
        end)
    end

    local function split_props(values, reserved)
        if kind(values) ~= "table" then fail("컴포넌트 props는 객체여야 합니다.", 0) end
        local snapshot = props.raw(values)
        local options = {}
        for key, value in snapshot do
            if not reserved[key] then options[key] = value end
        end
        return snapshot, options
    end

    api.Camera = api.camera
    api.PointLight = api.point_light
    function api.SpotLight(props) return scene_node("spot_light", props) end
    function api.SceneEnvironment(props) return scene_node("environment", props) end
    function api.Sound(props) return scene_node("sound", props) end
    function api.Mesh(props) return scene_node("mesh", props) end

    function api.Block(props)
        local snapshot, options = split_props(props, {model = true, children = true})
        return api.block(snapshot.model, options, snapshot.children)
    end

    function api.Group(props)
        local snapshot, options = split_props(props, {children = true})
        host.group_options(options)
        local children = snapshot.children
        check_children(children)
        local token = host.token()
        records[token] = {kind = "group", options = options, children = children}
        return token
    end

    local function bind_options(options)
        for _, value in options do
            if kind(value) == "function" then
                return binding(function()
                    local values = {}
                    for key, option in options do values[key] = read(option) end
                    return values
                end)
            end
        end
        return binding(options)
    end

    local function nodes(value, output, depth)
        if depth > 32 then fail("자식 배열 깊이를 초과했습니다.", 0) end
        if value == nil then return end
        if records[value] then
            output[#output + 1] = value
            if #output > 128 then fail("자식 노드 한도를 초과했습니다.", 0) end
        elseif kind(value) == "table" then
            host.array(value)
            for index = 1, #value do nodes(value[index], output, depth + 1) end
        else
            fail("자식은 컴포넌트·블록 선언 또는 선언 배열이어야 합니다.", 0)
        end
    end

    local function collect(value)
        local output = {}
        nodes(value, output, 0)
        return output
    end

    local function visit(token, parent_scope, parent_block, scene, used, postorder, depth)
        if depth > 32 then fail("컴포넌트 깊이를 초과했습니다.", 0) end
        if used[token] then fail("같은 자식 선언을 여러 위치에 사용할 수 없습니다.", 0) end
        used[token] = true
        local item = mounted[token]
        if item and not item.scope.active then
            mounted[token] = nil
            item = nil
        end
        if item and (item.scope.parent ~= parent_scope or item.parent_block ~= parent_block) then
            fail("기존 선언의 부모를 바꿀 수 없습니다. 같은 부모 안의 순서 변경은 가능합니다.", 0)
        end
        if not item then
            item = {token = token, scope = scope(parent_scope), parent_block = parent_block, scene = scene}
            mounted[token] = item
            item.scope.token = token
            local record = records[token]
            if record.kind == "component" then
                component_runs += 1
                item.output = invoke(item.scope, record.body, record.props, true)
            elseif record.kind == "when" then
                invoke(item.scope, function() item.condition = binding(record.condition) end)
            elseif record.kind == "entry" then
                core.limit("목록 항목", entry_count + 1)
                local entry = record.entry
                entry.scope = item.scope
                item.scope.entry = entry
                entry_count += 1
                item.output = invoke(item.scope, function()
                    own(function()
                        entry_count -= 1
                        record.list.entries[entry.key] = nil
                        records[entry.token] = nil
                        entry.scope, entry.value, entry.data_source, entry.index_source = nil, nil, nil, nil
                    end)
                    local data, index
                    entry.data_source, data = entry_source(entry.value)
                    entry.index_source, index = entry_source(entry.index)
                    entry.value, entry.index = nil, nil
                    return record.render(data, index)
                end, nil, true)
            elseif record.kind == "list" then
                core.limit("목록", list_count + 1)
                list_count += 1
                lists[#lists + 1] = item
                item.entries, item.ordered = {}, {}
                invoke(item.scope, function()
                    own(function()
                        list_count -= 1
                        for _, entry in item.entries do records[entry.token] = nil end
                        for index = 1, #lists do
                            if lists[index] == item then
                                for offset = index, #lists - 1 do lists[offset] = lists[offset + 1] end
                                lists[#lists] = nil
                                break
                            end
                        end
                        item.entries, item.ordered, item.list_plan = {}, {}, nil
                    end)
                    item.list_binding = binding(function() return list_plan(record) end)
                end)
            elseif record.kind == "group" then
                item.group_id = host.group_id()
                invoke(item.scope, function()
                    item.group = bind_options(record.options)
                    item.group.layout_item = item
                    item.child_binding = binding(record.children)
                    if item.group.active or item.child_binding.active then
                        item.bindings = {item.group, item.child_binding}
                    end
                end)
            elseif record.kind == "scene_node" then
                item.node = host.create_node(record.node_kind)
                track_animation(item, record)
                item.scope.cleanups[#item.scope.cleanups + 1] = function() host.retire_node(item.node) end
                invoke(item.scope, function()
                    item.node_options = bind_options(record.options)
                    item.node_options.layout_item = item
                    if item.node_options.active then item.bindings = {item.node_options} end
                end)
            else
                invoke(item.scope, function() item.definition = binding(record.definition) end)
                item.block = host.create(item.definition.value, record.color ~= nil)
                track_animation(item, record)
                by_block[item.block] = item
                item.scope.cleanups[#item.scope.cleanups + 1] = function()
                    by_block[item.block] = nil
                    host.retire(item.block)
                end
                invoke(item.scope, function()
                    item.cell = binding(record.cell)
                    item.color = binding(record.color)
                    item.child_binding = binding(record.children)
                    item.placed = binding(record.placed)
                    item.definition.layout_item, item.cell.layout_item, item.color.layout_item = item, item, item
                    if item.definition.active or item.cell.active or item.color.active
                        or item.child_binding.active or item.placed.active then
                        item.bindings = {item.definition, item.cell, item.color, item.child_binding, item.placed}
                    end
                    local callback = props.callback(record.click, "on_click")
                    if callback then
                        item.pending_click = function(event)
                            return invoke(item.scope, callback, event)
                        end
                    end
                end)
            end
        end
        local record = records[token]
        if item.condition then
            if item.condition.active and dependencies_changed(item.condition) then evaluate(item.condition) end
            if kind(item.condition.value) ~= "boolean" then fail("when 조건은 boolean이어야 합니다.", 0) end
            item.output = if item.condition.value then record.children else nil
        elseif item.list_binding then
            if dependencies_changed(item.list_binding) then evaluate(item.list_binding) end
            reconcile_list(item, record)
        elseif item.bindings then
            for _, value in item.bindings do
                if value.active and dependencies_changed(value) then evaluate(value) end
            end
        end
        local content = if item.child_binding then item.child_binding.value else item.output
        if content == nil then
            item.children, item.child_content = empty_children, nil
        elseif item.child_content ~= content
            or ((record.kind == "component" or record.kind == "entry") and kind(content) == "table" and not frozen(content)) then
            item.children = collect(content)
            item.child_content = content
        end
        for _, child in item.children do
            visit(child, item.scope, item.block or parent_block, scene, used, postorder, depth + 1)
        end
        if not item.did_mount then
            postorder[#postorder + 1] = item
        end
    end

    local layout_order = 0
    local function layout(token, output, placement_order, group, included)
        local item = mounted[token]
        if included then
            included[item] = true
        else
            layout_order += 1
            item.layout_order = layout_order
        end
        item.inherited_group = group
        if item.group then group = host.group_frame(group, item.group.value, item.group_id) end
        if item.block then
            if not included then item.layout_index = #output + 1 end
            output[#output + 1] = {
                block = item.block, parent = item.parent_block, scene = item.scene,
                cell = item.cell.value, color = item.color.value,
                placed = item.placed.value, definition = item.definition.value, group = group,
                continuous = records[token].continuous,
            }
        elseif item.node then
            output[#output + 1] = {node = item.node, parent = item.parent_block,
                scene = item.scene, options = item.node_options.value, group = group}
        end
        local child_group = if item.block then nil else group
        for _, child in item.children do layout(child, output, placement_order, child_group, included) end
        if item.block then placement_order[#placement_order + 1] = item end
    end

    local function sync_placements(order, presence)
        local first_error
        local entering = {}
        -- Release every removed placement before starting replacements, child before parent.
        for _, item in order do
            local placed = presence[item.layout_index]
            item.is_placed = placed
            local record = records[item.token]
            local committed = record.on_commit
            if committed then committed(placed) end
            if not placed and item.scope.placement then
                local owner = item.scope.placement
                item.scope.placement = nil
                local ok, result = protect(cleanup, owner)
                if not ok and not first_error then first_error = result end
            end
            if placed and record.spawn and not item.scope.placement then entering[#entering + 1] = item end
        end
        if first_error then fail(first_error, 0) end
        for _, item in entering do
            if item.scope.active and not item.scope.placement then
                local hook = records[item.token].spawn
                local owner = scope(item.scope, true)
                item.scope.placement = owner
                spawn_count += 1
                spawn_runs += 1
                owner.cleanups[1] = function()
                    spawn_count -= 1
                    spawn_cleanups += 1
                end
                local ok, result = protect(invoke, owner, function()
                    local dispose = hook(item.block)
                    if dispose ~= nil then
                        if kind(dispose) ~= "function" then fail("on_spawn 반환값은 정리 함수 또는 nil이어야 합니다.", 0) end
                        own(dispose)
                    end
                end)
                if not ok then
                    item.scope.placement = nil
                    protect(cleanup, owner)
                    fail(result, 0)
                end
            end
        end
    end

    local function same_cell(a, b)
        return a.x == b.x and a.y == b.y and a.z == b.z
    end

    local function same_collisions(previous, current)
        if not previous or #previous ~= #current then return false end
        for index, event in current do
            local old = previous[index]
            if event.target ~= old.target or event.blocker ~= old.blocker
                or not same_cell(event.from_cell, old.from_cell)
                or not same_cell(event.to_cell, old.to_cell)
                or not same_cell(event.from_position, old.from_position)
                or not same_cell(event.to_position, old.to_position)
                or not same_cell(event.hit_cell, old.hit_cell) then
                return false
            end
        end
        return true
    end

    local function dispatch_blocked(collision)
        local target = by_block[collision.target]
        local owner = if target then target.scope else nil
        local handled, stopped = false, false
        local active_event
        while owner and not stopped do
            local record = if owner.token then records[owner.token] else nil
            if owner.active and record and record.blocked then
                local event = {
                    phase = "before_commit", target = collision.target,
                    current_target = mounted[owner.token].block, blocker = collision.blocker,
                    from_cell = collision.from_cell, to_cell = collision.to_cell, hit_cell = collision.hit_cell,
                    from_position = collision.from_position, to_position = collision.to_position,
                }
                event.stop_propagation = function()
                    if active_event ~= event then fail("현재 처리 중인 충돌 이벤트가 아닙니다.", 0) end
                    host.check()
                    stopped = true
                end
                host.seal_event(event)
                handled, active_event = true, event
                local ok, result = protect(invoke, owner, record.blocked, event)
                active_event = nil
                if not ok then fail(result, 0) end
            end
            owner = owner.parent
        end
        return handled
    end

    local function remove_unused(used)
        local removed = {}
        for token, item in mounted do
            if not used[token] then removed[#removed + 1] = item end
        end
        local removal_parents = {}
        for _, item in removed do
            local parent = item.scope.parent
            if parent and (not parent.token or used[parent.token]) then removal_parents[parent] = true end
        end
        for parent in removal_parents do
            for index = #parent.children, 1, -1 do
                local child = parent.children[index]
                if child.token and not used[child.token] then cleanup(child, true) end
            end
        end
        for _, item in removed do
            mounted[item.token] = nil
        end
        local active_roots = {}
        for _, root in roots do if root.scope.active then active_roots[#active_roots + 1] = root end end
        roots = active_roots
    end

    local function recover(previous, collisions)
        if same_collisions(previous, collisions) then
            fail("이미 점유된 격자 셀입니다. on_blocked 이후에도 같은 충돌이 남았습니다.", 0)
        end
        local handled = false
        for _, collision in collisions do
            if dispatch_blocked(collision) then handled = true end
        end
        if not handled then fail("이미 점유된 격자 셀입니다.", 0) end
        return collisions
    end

    local function earlier(a, b) return a.layout_order < b.layout_order end

    local function sync(previous_collisions)
        local full, changed = core.layout_changes()
        if not full then
            local ordered, included, output, placement_order = {}, {}, {}, {}
            for item in changed do ordered[#ordered + 1] = item end
            sort(ordered, earlier)
            for _, item in ordered do
                if not included[item] then
                    layout(item.token, output, placement_order, item.inherited_group, included)
                end
            end
            if host.commit_delta(output) then
                core.synchronized()
                for _, item in placement_order do
                    local committed = records[item.token].on_commit
                    if committed then committed(item.is_placed) end
                end
                return
            end
        end
        host.allow_full_layout()
        local used, postorder = {}, {}
        -- Retain the last valid scopes while a collision handler can still change the candidate.
        core.prepare(true)
        for _, root in roots do
            if root.scope.active then
                for _, token in root.nodes do
                    visit(token, root.scope, nil, root.scene, used, postorder, 0)
                end
            end
        end
        core.prepare(false)
        -- Entry updates can invalidate bindings in another branch; settle those before layout.
        if core.has_dirty() then return previous_collisions end
        local output, placement_order = {}, {}
        layout_order = 0
        for _, root in roots do
            if root.scope.active then
                for _, token in root.nodes do layout(token, output, placement_order) end
            end
        end
        local presence, collisions = host.commit(output)
        if collisions then return recover(previous_collisions, collisions) end
        core.synchronized()
        remove_unused(used)
        host.finish_retirement()
        core.validate_limits()
        core.limit("목록", list_count)
        core.limit("목록 항목", entry_count)
        if core.has_dirty() then return end
        for _, item in postorder do
            if item.scope.active and item.pending_click then
                item.scope.cleanups[#item.scope.cleanups + 1] = host.subscribe(item.block, item.pending_click)
                item.pending_click = nil
            end
            if item.scope.active and records[item.token].interact and not interactions[item.block] then
                interactions[item.block] = item
                item.scope.cleanups[#item.scope.cleanups + 1] = function() interactions[item.block] = nil end
            end
        end
        sync_placements(placement_order, presence)
        for _, item in postorder do
            if item.scope.active then
                item.did_mount = true
                for _, hook in item.scope.mounts do
                    if item.scope.active then invoke(item.scope, hook, nil) end
                end
                item.scope.mounts = {}
            end
        end
    end

    local function status()
        local keys = ""
        for index, item in lists do
            if index > 1 then keys ..= " / " end
            for offset, entry in item.ordered do
                if offset > 1 then keys ..= " → " end
                keys ..= entry.key
            end
        end
        host.list_status(list_count, entry_count, keys)
        host.spawn_status(spawn_count, spawn_runs, spawn_cleanups)
    end

    local function dispatch_pushes()
        local events = host.take_pushes()
        if not events then return end
        for _, event in events do
            local item = by_block[event.target]
            if item and item.scope.active then
                local record = records[item.token]
                if record.sync_push then record.sync_push(event.delta) end
                if record.pushed then invoke(item.scope, record.pushed, event) end
            end
        end
        return true
    end

    function api.mount(node, options)
        host.check()
        core.check_open()
        local root = {scope = scope(core.owner()), scene = host.scene(options), nodes = collect(node)}
        root.scope.scene = root.scene
        roots[#roots + 1] = root
        core.request_mount()
        return function()
            if not root.scope.active then return end
            host.check(true)
            cleanup(root.scope)
            core.request_sync()
        end
    end

    return {
        unmount_scene = function(scene)
            for _, root in roots do
                if root.scope.active and root.scene == scene then cleanup(root.scope) end
            end
            core.request_sync()
        end,
        physics_block = function(model, options, children) return declare_block(model, options, children, true) end,
        sync = sync,
        status = status,
        interact = interact,
        animation_handler = animation_handler,
        on_commit = function(token, callback) records[token].on_commit = callback end,
        on_push = function(token, callback) records[token].sync_push = callback end,
        dispatch_pushes = dispatch_pushes,
        runs = function() return component_runs end,
        clear = function()
            records, mounted, roots, interactions, animations, by_block = host.weak_table(), {}, {}, {}, {}, {}
        end,
    }
end
