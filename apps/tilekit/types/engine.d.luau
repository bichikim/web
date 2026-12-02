type TilekitValue<T> = T | (() -> T)
export type TilekitCell = {x: number, y: number, z: number}
export type TilekitVector = {x: number?, y: number?, z: number?}
type TilekitColor = {r: number, g: number, b: number}
type TilekitDirection = "up" | "down" | "left" | "right"
type TilekitDispose = () -> ()

declare extern type TilekitNode with end
declare extern type TilekitUiNode with end
declare extern type TilekitClip with end
declare extern type TilekitSound with end
declare extern type TilekitModel with
    clip: (name: string) -> TilekitClip
end
declare extern type TilekitBlock with
    id: string
    set_color: (color: TilekitColor) -> ()
    subscribe: (kind: "click", callback: (event: TilekitClick) -> ()) -> TilekitDispose
end
declare extern type TilekitScene with
    is_active: boolean
    activate: () -> ()
    can_stand: (cell: TilekitCell) -> boolean
    block_at: (cell: TilekitCell) -> TilekitBlock?
    blocks_in_box: (min: TilekitCell, max: TilekitCell) -> {{block: TilekitBlock, cell: TilekitCell, position: TilekitCell}}
    spawn: (block: TilekitBlock, options: {cell: TilekitCell, parent: TilekitBlock?}) -> ()
    despawn: (block: TilekitBlock) -> ()
end

type TilekitHit = {position: TilekitCell?, normal: TilekitCell?, distance: number}
type TilekitRayHit = TilekitHit & {target: TilekitBlock}
type TilekitClick = {
    target: TilekitBlock,
    current_target: TilekitBlock,
    screen_position: {x: number, y: number},
    button: "primary" | "secondary" | "middle",
    hit: TilekitHit?,
    local_position: TilekitCell?,
    raycast_all: () -> {TilekitRayHit},
    stop_propagation: () -> (),
}
type TilekitInteract = {target: TilekitBlock, scene: TilekitScene, mover: TilekitMover?, source: TilekitBlock?, cell: TilekitCell?}
export type TilekitAnimation = {clip: TilekitClip, speed: number?, repeat_mode: string?}
export type TilekitChildren = TilekitNode | {TilekitChildren} | nil
export type TilekitBlockProps = {
    model: TilekitValue<TilekitModel?>?,
    cell: TilekitValue<TilekitCell>?,
    occupied_cells: {TilekitCell}?,
    occupied_size: TilekitCell?,
    model_offset: TilekitValue<TilekitVector>?,
    model_scale: TilekitValue<TilekitVector>?,
    model_rotation: TilekitValue<TilekitVector>?,
    color: TilekitValue<TilekitColor>?,
    collision: TilekitValue<boolean>?,
    placed: TilekitValue<boolean>?,
    animation: TilekitValue<TilekitAnimation?>?,
    children: TilekitChildren,
    on_click: ((TilekitClick) -> ())?,
    on_interact: ((TilekitInteract) -> ())?,
    on_spawn: ((TilekitBlock) -> TilekitDispose?)?,
}
export type TilekitMove = {
    mover: TilekitMover, scene: TilekitScene, from_scene: TilekitScene, to_scene: TilekitScene,
    from_cell: TilekitCell, to_cell: TilekitCell?, cause: "move" | "transfer", direction: TilekitDirection?,
}
type TilekitBlocked = TilekitMove & {reason: "space" | "rule", blocker: TilekitBlock?}
export type TilekitMover = {
    cell: () -> TilekitCell, facing_cell: () -> TilekitCell?, pose: () -> TilekitCell,
    moving: () -> boolean, scene: () -> TilekitScene, heading: () -> TilekitDirection,
    move: (action: string) -> (boolean, string?), transfer: (TilekitScene, TilekitCell) -> boolean,
    interact: () -> boolean, offset: (TilekitValue<TilekitVector>) -> (() -> TilekitVector),
}
type TilekitMoverProps = {
    scene: TilekitScene?, cell: TilekitCell, heading: TilekitDirection?, step_seconds: number?,
    can_enter: ((TilekitScene, TilekitCell) -> boolean)?,
    on_move_start: ((TilekitMove) -> ())?, on_move_end: ((TilekitMove) -> ())?,
    on_move_blocked: ((TilekitBlocked) -> ())?, on_transfer: ((TilekitMove) -> ())?,
}
type TilekitNodeOptions = {visible: TilekitValue<boolean>?}
type TilekitUiLayout = TilekitNodeOptions & {children: TilekitValue<{TilekitUiNode}>}
type TilekitUi = {
    Text: (TilekitNodeOptions & {text: TilekitValue<string>}) -> TilekitUiNode,
    Button: (TilekitNodeOptions & {label: TilekitValue<string>, disabled: TilekitValue<boolean>?, on_click: () -> ()}) -> TilekitUiNode,
    Meter: (TilekitNodeOptions & {label: TilekitValue<string>, value: TilekitValue<number>, max: TilekitValue<number>}) -> TilekitUiNode,
    Column: (TilekitUiLayout) -> TilekitUiNode,
    List: (TilekitUiLayout) -> TilekitUiNode,
    Row: (TilekitUiLayout) -> TilekitUiNode,
}
type TilekitScreenProps = {
    title: TilekitValue<string>, text: TilekitValue<string?>?, open: TilekitValue<boolean>?,
    choices: TilekitValue<{string}>?, on_select: ((number) -> ())?,
    on_cancel: (() -> ())?, cancel_label: TilekitValue<string>?,
    on_open: (({screen_id: number}) -> ())?, on_close: (({screen_id: number}) -> ())?,
    children: TilekitValue<{TilekitUiNode}>?,
}
type TilekitInput =
    {kind: "reset"} | {kind: "key", code: string, pressed: boolean}
    | {kind: "connected", id: number, mapping: string} | {kind: "disconnected", id: number}
    | {kind: "axis", id: number, index: number, value: number}
    | {kind: "button", id: number, index: number, pressed: boolean, pressed_changed: boolean, value: number}
type TilekitSave = boolean | number | string | {[string]: TilekitSave} | {TilekitSave}

declare engine: {
    UI: TilekitUi,
    Screen: (TilekitScreenProps) -> TilekitNode,
    Dialogue: ({open: TilekitValue<boolean>?, speaker: TilekitValue<string>, pages: TilekitValue<{string}>,
        on_close: ({completed: boolean}) -> ()}) -> TilekitNode,
    HUD: ({anchor: TilekitValue<string>?, visible: TilekitValue<boolean>?, items: TilekitValue<{{
        label: TilekitValue<string>, text: TilekitValue<string>?, icon: TilekitValue<string>?,
        value: TilekitValue<number>?, max: TilekitValue<number>?,
    }}>}) -> TilekitNode,
    component: ((() -> TilekitChildren) -> () -> TilekitNode)
        & (<Props>((Props) -> TilekitChildren) -> (Props) -> TilekitNode),
    create_signal: <T>(T) -> (() -> T, (T | ((T) -> T)) -> ()),
    create_memo: <T>(() -> T) -> (() -> T),
    create_effect: (() -> ()) -> TilekitDispose,
    on_mount: (() -> ()) -> (),
    on_cleanup: (TilekitDispose) -> TilekitDispose,
    prop: <T>(() -> T) -> (() -> T),
    merge_props: <T, U>(T, U) -> (T & U),
    batch: <R...>(() -> R...) -> R...,
    untrack: <R...>(() -> R...) -> R...,
    for_each: <T>(TilekitValue<{T}>, (T) -> (string | number), (() -> T, () -> number) -> TilekitChildren) -> TilekitNode,
    when: (TilekitValue<boolean>, TilekitChildren) -> TilekitNode,
    mount: (TilekitChildren, {scene: TilekitScene}?) -> TilekitDispose,
    default_scene: TilekitScene,
    create_scene: () -> TilekitScene,
    prepare_scene: ({scene: TilekitScene, on_ready: ({scene: TilekitScene}) -> (),
        on_error: (({scene: TilekitScene, error: string}) -> ())?}) -> TilekitDispose,
    unload_scene: (TilekitScene) -> (),
    SceneEvents: ({on_enter: (({scene: TilekitScene, from_scene: TilekitScene?, to_scene: TilekitScene}) -> ())?,
        on_exit: (({scene: TilekitScene, from_scene: TilekitScene?, to_scene: TilekitScene}) -> ())?}) -> TilekitNode,
    Block: (TilekitBlockProps) -> TilekitNode,
    create_block: (TilekitBlockProps) -> TilekitBlock,
    Group: ({position: TilekitValue<TilekitVector>?, rotation: TilekitValue<TilekitVector>?,
        scale: TilekitValue<TilekitVector>?, placed: TilekitValue<boolean>?, children: TilekitChildren}) -> TilekitNode,
    Mesh: ({model: TilekitValue<TilekitModel>, offset: TilekitValue<TilekitVector>?,
        rotation: TilekitValue<TilekitVector>?, scale: TilekitValue<TilekitVector>?,
        color: TilekitValue<TilekitColor>?, animation: TilekitValue<TilekitAnimation?>?, placed: TilekitValue<boolean>?}) -> TilekitNode,
    Camera: ({position: TilekitValue<TilekitVector>, target: TilekitValue<TilekitVector>,
        fov: TilekitValue<number>?, max_horizontal_fov: TilekitValue<number>?, active: TilekitValue<boolean>?}) -> TilekitNode,
    GridBody: (TilekitBlockProps & {mover: TilekitValue<TilekitMover>}) -> TilekitNode,
    FollowCamera: ({mover: TilekitValue<TilekitMover>, offset: TilekitValue<TilekitVector>,
        target_offset: TilekitValue<TilekitVector>?, fov: TilekitValue<number>?, max_horizontal_fov: TilekitValue<number>?}) -> TilekitNode,
    CellZone: ({cells: TilekitValue<{TilekitCell}>, on_enter: ((TilekitMove) -> ())?,
        on_exit: ((TilekitMove) -> ())?, on_arrive: ((TilekitMove) -> ())?}) -> TilekitNode,
    create_grid_mover: (TilekitMoverProps) -> TilekitMover,
    create_box_model: ({size: TilekitCell, color: TilekitColor}) -> TilekitModel,
    create_sphere_model: ({radius: number, color: TilekitColor}) -> TilekitModel,
    load_model: (string) -> TilekitModel,
    load_sound: (string) -> TilekitSound,
    play_sound: (TilekitSound) -> (),
    on_action: ((string) -> ()) -> TilekitDispose,
    on_input: ((TilekitInput) -> ()) -> TilekitDispose,
    input: {
        queue_action: (string) -> (),
        hold_action: (string?) -> (),
        gamepads: () -> {{id: number, mapping: string}},
        axis: (id: number, index: number) -> number,
    },
    save: {
        read: () -> (({[string]: TilekitSave} | {TilekitSave})?, string?),
        write: ({[string]: TilekitSave} | {TilekitSave}) -> (boolean, string?),
    },
}
