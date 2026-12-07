--!strict
local bind_controls = require("./common/controls")
return function()
    bind_controls()
    local Block, Mesh, GridBody = engine.Block, engine.Mesh, engine.GridBody
    local CellZone, FollowCamera = engine.CellZone, engine.FollowCamera
    local field, cabin = engine.default_scene, engine.create_scene()
    local function cell(x: number, z: number, y: number?)
        return {x = x, y = y or 0, z = z}
    end

    local function box(x: number, y: number, z: number, r: number, g: number, b: number)
        return engine.create_box_model({size = {x = x, y = y, z = z}, color = {r = r, g = g, b = b}})
    end

    local ox = engine.load_model("polyfork/ox.glb")
    local idle: TilekitAnimation = {clip = ox.clip("Idle")}
    local walk: TilekitAnimation = {clip = ox.clip("Walk"), speed = 5}
    local yaw = {up = 180, right = 90, down = 0, left = -90}
    local grounds = box(4, 0.20, 4, 0.48, 0.59, 0.37)
    local boards = box(4, 0.20, 3, 0.59, 0.41, 0.29)
    local weeds = box(0.94, 0.08, 0.94, 0.21, 0.48, 0.22)
    local door_post = box(0.22, 0.96, 0.12, 0.35, 0.77, 0.83)
    local door_beam = box(0.22, 0.12, 0.94, 0.35, 0.77, 0.83)
    local rock = box(0.88, 0.67, 0.88, 0.41, 0.44, 0.50)
    local arena_floor = box(4, 0.20, 4, 0.52, 0.45, 0.30)
    local moss_body = box(0.70, 0.57, 0.57, 0.25, 0.48, 0.33)
    local moss_head = box(0.43, 0.43, 0.46, 0.40, 0.64, 0.34)
    local horn = box(0.13, 0.32, 0.12, 0.93, 0.77, 0.42)
    local single_cell = {cell(0, 0)}
    local field_start, cabin_start = cell(1, 2), cell(2, 1)
    local field_door, cabin_door = cell(3, 2), cell(0, 1)
    local grass_cells = {cell(2, 2), cell(2, 1)}
    local read_preview: (() -> string)?

    local function marker(model: TilekitModel, position: TilekitCell)
        return Mesh({model = model, offset = {x = position.x + 0.5, y = 1.03, z = position.z + 0.5}})
    end

    local function wall(position: TilekitCell, height: number?)
        local scale = height or 1
        return Block({cell = position, occupied_cells = single_cell,
            model = rock, model_offset = {x = 0.5, y = 0.335 * scale, z = 0.5},
            model_scale = {x = 1, y = scale, z = 1}})
    end

    local function door_frame(position: TilekitCell)
        return {
            Mesh({model = door_post, offset = {x = position.x + 0.5, y = 1.48, z = position.z + 0.09}}),
            Mesh({model = door_post, offset = {x = position.x + 0.5, y = 1.48, z = position.z + 0.91}}),
            Mesh({model = door_beam, offset = {x = position.x + 0.5, y = 2, z = position.z + 0.5}}),
        }
    end

    local Terrain = engine.component(function(props: {depth: number, model: TilekitModel, children: TilekitChildren})
        local floor = {}
        for z = 0, props.depth - 1 do
            for x = 0, 3 do floor[#floor + 1] = cell(x, z) end
        end
        return Block({cell = cell(0, 0, -1), occupied_cells = floor, model = props.model,
            model_offset = {x = 2, y = 0.9, z = props.depth / 2}, children = props.children})
    end)

    local Door = engine.component(function(props: {cell: TilekitCell, destination: {scene: TilekitScene, cell: TilekitCell}})
        return CellZone({cells = {props.cell}, on_enter = function(event)
            if event.cause == "move" then
                event.mover.transfer(props.destination.scene, props.destination.cell)
            end
        end})
    end)

    local Player = engine.component(function(props: {mover: TilekitMover})
        local body: TilekitBlockProps = {
            model = ox, model_offset = {x = 0.5, y = 0, z = 0.5},
            model_scale = {x = 0.38, y = 0.38, z = 0.38},
            model_rotation = engine.prop(function(): TilekitVector return {y = yaw[props.mover.heading()]} end),
            animation = engine.prop(function() return if props.mover.moving() then walk else idle end),
        }
        return {
            GridBody(engine.merge_props(props, body)),
            FollowCamera(engine.merge_props(props, {
                offset = {x = 2.6, y = 5.4, z = 5.8},
                target_offset = {x = 0.5, y = 0.1, z = 0.5}, fov = 39,
            })),
        }
    end)

    local Field = engine.component(function(props: {player: TilekitNode, on_grass_arrive: (TilekitMove) -> (), visible: () -> boolean})
        local decoration: {TilekitChildren} = {
            marker(weeds, grass_cells[1]), marker(weeds, grass_cells[2]), door_frame(field_door),
        }
        return {
            Terrain({depth = 4, model = grounds, children = engine.when(props.visible, decoration)}),
            wall(cell(0, 2)), wall(cell(2, 3), 0.4),
            CellZone({cells = grass_cells, on_arrive = props.on_grass_arrive}),
            Door({cell = field_door, destination = {scene = cabin, cell = cabin_start}}),
            props.player,
        }
    end)

    local Cabin = engine.component(function(props: {player: TilekitNode, visible: () -> boolean})
        return {
            Terrain({depth = 3, model = boards, children = engine.when(props.visible, door_frame(cabin_door))}),
            Door({cell = cabin_door, destination = {scene = field, cell = field_start}}),
            props.player,
        }
    end)

    local function Arena()
        return {
            Terrain({depth = 4, model = arena_floor, children = {
                Mesh({model = ox, offset = {x = 1.12, y = 1, z = 2.45},
                    scale = {x = 0.53, y = 0.53, z = 0.53}, rotation = {y = 90}, animation = idle}),
                engine.Group({position = {x = 2.88, y = 1, z = 1.38}, children = {
                    Mesh({model = moss_body, offset = {x = 0, y = 0.285, z = 0}}),
                    Mesh({model = moss_head, offset = {x = -0.42, y = 0.43, z = 0}}),
                    Mesh({model = horn, offset = {x = -0.47, y = 0.73, z = -0.16}, rotation = {z = -18}}),
                    Mesh({model = horn, offset = {x = -0.47, y = 0.73, z = 0.16}, rotation = {z = -18}}),
                }}),
            }}),
            engine.Camera({position = {x = 4.4, y = 4.2, z = 6.2},
                target = {x = 2, y = -0.35, z = 1.9}, fov = 40}),
        }
    end

    local Battle = engine.component(function(props: {open: () -> boolean, on_finish: () -> ()})
        local UI = engine.UI
        local opening = {ally = 12, wild = 10, message = "이끼뿔이 나타났어요."}
        local turn, set_turn = engine.create_signal(opening)
        local function finish()
            props.on_finish()
        end
        local function take_turn(choice)
            local current = turn()
            if current.wild == 0 or current.ally == 0 then
                finish()
                return
            end
            local wild = if choice == 1 then current.wild - 4 else current.wild
            if wild <= 0 then
                set_turn({ally = current.ally, wild = 0, message = "승리했어요."})
                return
            end
            local ally = current.ally - (if choice == 1 then 3 else 1)
            local message = if ally <= 0 then "돌뿔이 쓰러졌어요."
                elseif choice == 1 then "돌뿔이 공격하고 이끼뿔이 반격했어요."
                else "돌뿔이 몸을 낮춰 피해를 줄였어요."
            set_turn({ally = if ally > 0 then ally else 0, wild = wild, message = message})
        end
        local function fighting()
            local current = turn()
            return current.wild > 0 and current.ally > 0
        end
        return engine.Screen({
            open = props.open, title = "야생 이끼뿔",
            on_open = function() set_turn(opening) end,
            text = function() return turn().message end,
            children = {
                UI.Row({children = {
                    UI.Meter({label = "돌뿔 · HP", value = function() return turn().ally end, max = 12}),
                    UI.Meter({label = "이끼뿔 · HP", value = function() return turn().wild end, max = 10}),
                }}),
                UI.Row({children = {
                    UI.Button({label = "공격", visible = fighting, on_click = function() take_turn(1) end}),
                    UI.Button({label = "방어", visible = fighting, on_click = function() take_turn(2) end}),
                    UI.Button({label = "들판으로 돌아가기", visible = function() return not fighting() end,
                        on_click = finish}),
                }}),
            },
            cancel_label = "물러나기",
            on_cancel = finish,
        })
    end)

    local Game = engine.component(function()
        local steps, checks, encounters = 0, 0, 0
        local blocked = false
        local battle_open, set_battle_open = engine.create_signal(false)
        local arena: TilekitScene?
        local transition_error: string?
        local mover = engine.create_grid_mover({scene = field, cell = field_start, on_move_end = function()
            steps += 1
        end})
        local function roll_encounter(event: TilekitMove)
            if event.cause ~= "move" then return end
            checks += 1
            if checks % 2 == 1 then
                transition_error = nil
                encounters += 1
                local next_arena = engine.create_scene()
                arena = next_arena
                engine.mount(Arena(), {scene = next_arena})
                engine.prepare_scene({scene = next_arena, on_ready = function()
                    next_arena.activate()
                    set_battle_open(true)
                end, on_error = function(event)
                    transition_error = event.error
                    engine.unload_scene(next_arena)
                    arena = nil
                end})
            end
        end

        engine.on_action(function(action)
            if arena then return end
            local moved, reason = mover.move(action)
            if moved or reason == "blocked" then blocked = not moved end
        end)
        local function show_maps() return not battle_open() end
        local player_props = {mover = mover}
        engine.mount(Field({player = Player(player_props), on_grass_arrive = roll_encounter, visible = show_maps}),
            {scene = field})
        engine.mount(Cabin({player = Player(player_props), visible = show_maps}), {scene = cabin})

        read_preview = function()
            local position = mover.cell()
            local name = if mover.scene() == field then "들판" else "오두막"
            local detail = if mover.moving() then " · 이동 중" elseif blocked then " · 길이 막혀 있어요."
                elseif transition_error then " · " .. transition_error else ""
            return name .. " (" .. position.x .. ", " .. position.z .. ") · 걸음 " .. steps
                .. " · 조우 판정 " .. checks .. " · 조우 " .. encounters .. detail
        end

        return Battle({open = battle_open, on_finish = function()
            field.activate()
            set_battle_open(false)
            if arena then engine.unload_scene(arena) end
            arena = nil
        end})
    end)

    local unmount = engine.mount(Game())
    return unmount, function() return if read_preview then read_preview() else "" end
end
