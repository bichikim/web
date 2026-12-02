#[path = "components/group.rs"]
pub(super) mod group;
#[path = "components/layout.rs"]
mod layout;
#[path = "components/physics.rs"]
mod physics;
#[path = "components/values.rs"]
mod values;
use layout::{Layout, layout};
use values::copy_value;
pub(super) use values::dense;

use super::*;

const MAX_DECLARATIONS: usize = MAX_SCENE_ITEMS * 2;

pub(super) struct Runtime {
    pub flush: Function,
    pub close: Function,
    pub begin_frame: Function,
    pub tick_tweens: Function,
    pub dispatch_action: Function,
    pub dispatch_input: Function,
    pub screen_focus: Function,
    pub screen_view: Function,
    pub animation_handler: Function,
}

struct Declaration {
    owner: Rc<()>,
    count: Rc<Cell<usize>>,
}
impl UserData for Declaration {}
impl Drop for Declaration {
    fn drop(&mut self) {
        self.count.set(self.count.get() - 1);
    }
}

struct Definition {
    owner: Rc<()>,
    value: Arc<blocks::BlockDefinition>,
}
impl UserData for Definition {}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
    handles: &Table,
    recovery_deadline: &Rc<Cell<Option<Instant>>>,
    interrupt_limit: &Rc<Cell<u32>>,
    interrupts: &Rc<Cell<u32>>,
) -> mlua::Result<Runtime> {
    let host = lua.create_table()?;
    let input = state.borrow().input_actions.clone();
    host.set(
        "release_held_action",
        lua.create_function(move |_, ()| {
            input.borrow_mut().hold(None);
            Ok(())
        })?,
    )?;
    let frame_limit = interrupt_limit.clone();
    host.set(
        "allow_full_layout",
        lua.create_function(move |_, ()| {
            // A structural commit may traverse the full scene. Its allowance is shared by
            // all stabilization passes and never resets the work already counted this frame.
            if frame_limit.get() == MAX_INTERRUPTS {
                frame_limit.set(MAX_LAYOUT_INTERRUPTS);
            }
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "chunk_allowance",
        lua.create_function({
            let data = state.clone();
            let count = interrupts.clone();
            move |_, ()| Ok(data.borrow().chunk_budget.allowance(count.get()))
        })?,
    )?;
    host.set(
        "chunk_work_pending",
        lua.create_function({
            let data = state.clone();
            move |_, pending: bool| {
                data.borrow_mut().chunk_work_pending = pending;
                Ok(())
            }
        })?,
    )?;
    host.set(
        "chunk_budget_in_use",
        lua.create_function({
            let data = state.clone();
            move |_, registered: bool| {
                data.borrow_mut().chunk_budget.set_in_use(registered);
                Ok(())
            }
        })?,
    )?;
    host.set(
        "preview_chunk_counter",
        lua.create_function({
            let state = state.clone();
            move |lua, ()| {
                if state.borrow().preview_chunks.is_none() {
                    return Ok(None);
                }
                let state = state.clone();
                lua.create_function(move |_, mounted: bool| {
                    if let Some(count) = &mut state.borrow_mut().preview_chunks {
                        *count = if mounted {
                            *count + 1
                        } else {
                            count.saturating_sub(1)
                        };
                    }
                    Ok(())
                })
                .map(Some)
            }
        })?,
    )?;
    host.set(
        "check",
        lua.create_function(move |_, allow_cleanup: Option<bool>| {
            let state = data.borrow();
            if allow_cleanup == Some(true)
                && state.evaluating == 0
                && matches!(state.phase, Phase::Stopping | Phase::Failed)
            {
                return Ok(());
            }
            blocks::running(&state)
        })?,
    )?;
    let data = state.clone();
    host.set(
        "lifecycle",
        lua.create_function(move |_, allow_cleanup: Option<bool>| {
            let state = data.borrow();
            if state.in_pure_read() {
                return Err(mlua::Error::runtime(
                    "순수 계산 중 수명 훅을 등록할 수 없습니다.",
                ));
            }
            if allow_cleanup != Some(true)
                && !matches!(state.phase, Phase::Starting | Phase::Running)
            {
                return Err(mlua::Error::runtime("스크립트가 실행 중이 아닙니다."));
            }
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "begin_effect",
        lua.create_function(move |_, ()| {
            let mut state = data.borrow_mut();
            state.evaluating += 1;
            state.effect_depth += 1;
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "end_effect",
        lua.create_function(move |_, ()| {
            let mut state = data.borrow_mut();
            state.evaluating -= 1;
            state.effect_depth -= 1;
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "begin_read",
        lua.create_function(move |_, ()| {
            data.borrow_mut().evaluating += 1;
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "end_read",
        lua.create_function(move |_, ()| {
            data.borrow_mut().evaluating -= 1;
            Ok(())
        })?,
    )?;
    let count = Rc::new(Cell::new(0));
    let owner = state.borrow().owner.clone();
    host.set(
        "token",
        lua.create_function(move |lua, ()| {
            if count.get() >= MAX_DECLARATIONS {
                // Retired chunks may still have unreachable declaration userdata.
                lua.gc_collect()?;
            }
            if count.get() >= MAX_DECLARATIONS {
                return Err(mlua::Error::runtime("선언 노드 한도를 초과했습니다."));
            }
            count.set(count.get() + 1);
            lua.create_userdata(Declaration {
                owner: owner.clone(),
                count: count.clone(),
            })
        })?,
    )?;
    host.set(
        "weak_table",
        lua.create_function(|lua, ()| {
            let table = lua.create_table()?;
            table.set_metatable(Some(lua.create_table_from([("__mode", "k")])?))?;
            Ok(table)
        })?,
    )?;
    let owner = state.borrow().owner.clone();
    host.set(
        "copy",
        lua.create_function(move |lua, (value, functions): (mlua::Value, bool)| {
            copy_value(lua, value, &owner, functions, &mut BTreeSet::new(), &mut 0)
        })?,
    )?;
    host.set(
        "props_view",
        lua.create_function(|lua, (index, iterate): (Function, Function)| {
            let metatable = lua.create_table()?;
            metatable.raw_set("__index", index)?;
            metatable.raw_set("__iter", iterate)?;
            metatable.raw_set("__metatable", "Tilekit props")?;
            let view = lua.create_table()?;
            view.set_metatable(Some(metatable))?;
            view.set_readonly(true);
            Ok(view)
        })?,
    )?;
    host.set(
        "array",
        lua.create_function(|_, table: Table| dense(&table, 128))?,
    )?;
    host.set(
        "grid_cell",
        lua.create_function(|lua, value: Table| {
            let cell = blocks::cell(value)?;
            let record = lua.create_table_from([("x", cell.x), ("y", cell.y), ("z", cell.z)])?;
            record.set_readonly(true);
            Ok(record)
        })?,
    )?;
    host.set(
        "seal_event",
        lua.create_function(|_, event: Table| {
            event.set_readonly(true);
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "interaction_event",
        lua.create_function(
            move |lua, (target, payload): (Option<AnyUserData>, mlua::Value)| {
                let state = data.borrow();
                blocks::running(&state)?;
                let Some(target) = target else {
                    return Ok(None);
                };
                let cell = {
                    let block = target.borrow::<BlockHandle>()?;
                    if !Rc::ptr_eq(&block.state, &data) {
                        return Err(mlua::Error::runtime("다른 엔진의 블록 인스턴스입니다."));
                    }
                    let Some(placement) = state.placements.get(&block.id) else {
                        return Ok(None);
                    };
                    placement.world_cell
                };
                let payload = copy_value(
                    lua,
                    payload,
                    &state.owner,
                    false,
                    &mut BTreeSet::new(),
                    &mut 0,
                )?;
                let cell = lua.create_table_from([("x", cell.x), ("y", cell.y), ("z", cell.z)])?;
                cell.set_readonly(true);
                let event = lua.create_table()?;
                event.raw_set("target", target)?;
                event.raw_set("cell", cell)?;
                event.raw_set("data", payload)?;
                Ok(Some(event))
            },
        )?,
    )?;
    let data = state.clone();
    host.set(
        "definition",
        lua.create_function(move |lua, (model, options): (Option<AnyUserData>, Table)| {
            let allowed = [
                "cell",
                "color",
                "on_click",
                "on_interact",
                "on_blocked",
                "on_push",
                "on_spawn",
                "placed",
                "occupied_cells",
                "occupied_size",
                "occupied_regions",
                "collidable",
                "model_offset",
                "model_scale",
                "model_rotation",
                "animation",
                "on_animation_start",
                "on_animation_end",
            ];
            if options.metatable().is_some() {
                return Err(mlua::Error::runtime("블록 옵션은 일반 객체여야 합니다."));
            }
            for key in options.clone().pairs::<String, mlua::Value>() {
                if !allowed.contains(&key?.0.as_str()) {
                    return Err(mlua::Error::runtime("지원하지 않는 블록 옵션입니다."));
                }
            }
            let definition = lua.create_table()?;
            definition.raw_set("model", model)?;
            for key in [
                "occupied_cells",
                "occupied_size",
                "occupied_regions",
                "collidable",
                "model_offset",
                "model_scale",
                "model_rotation",
                "animation",
            ] {
                definition.raw_set(key, options.raw_get::<mlua::Value>(key)?)?;
            }
            let state = data.borrow();
            lua.create_userdata(Definition {
                owner: state.owner.clone(),
                value: blocks::read_definition(&state, &definition, true)?,
            })
        })?,
    )?;
    let data = state.clone();
    let refs = handles.clone();
    host.set(
        "create",
        lua.create_function(move |lua, (value, bound_color): (AnyUserData, bool)| {
            let value = value.borrow::<Definition>()?;
            let mut state = data.borrow_mut();
            blocks::running(&state)?;
            if !Rc::ptr_eq(&value.owner, &state.owner) {
                return Err(mlua::Error::runtime("다른 엔진의 정의입니다."));
            }
            let (handle, id) =
                blocks::create_managed(lua, &mut state, &data, &refs, value.value.clone())?;
            if bound_color {
                state.managed_colors.insert(id.clone());
            }
            state.managed.insert(id);
            Ok(handle)
        })?,
    )?;
    let data = state.clone();
    host.set(
        "retire",
        lua.create_function(move |_, value: AnyUserData| {
            let block = value.borrow::<BlockHandle>()?;
            let mut state = data.borrow_mut();
            if state.managed.contains(&block.id) {
                state.retiring.insert(block.id.clone());
            }
            Ok(())
        })?,
    )?;
    host.set(
        "subscribe",
        lua.create_function(|lua, (block, handler): (AnyUserData, Function)| {
            subscribe_click(lua, &*block.borrow::<BlockHandle>()?, "click", handler)
        })?,
    )?;
    let data = state.clone();
    let refs = handles.clone();
    let deadline = recovery_deadline.clone();
    host.set(
        "commit",
        lua.create_function(move |lua, items: Table| {
            check_recovery_deadline(deadline.get())?;
            match layout(lua, &mut data.borrow_mut(), &refs, items)? {
                Layout::Applied(presence) => Ok((Some(presence), None)),
                Layout::Blocked(events) => {
                    if deadline.get().is_none() {
                        deadline.set(Some(Instant::now() + BLOCKED_RECOVERY_TIME));
                    }
                    Ok((None, Some(events)))
                }
            }
        })?,
    )?;
    let data = state.clone();
    let deadline = recovery_deadline.clone();
    host.set(
        "commit_delta",
        lua.create_function(move |_, items: Table| {
            check_recovery_deadline(deadline.get())?;
            layout::update(&mut data.borrow_mut(), &items)
        })?,
    )?;
    let data = state.clone();
    let refs = handles.clone();
    host.set(
        "finish_retirement",
        lua.create_function(move |_, ()| layout::finish_retirement(&mut data.borrow_mut(), &refs))?,
    )?;
    let data = state.clone();
    let default_scene: AnyUserData = engine.raw_get("default_scene")?;
    host.set(
        "scene",
        lua.create_function(move |lua, options: Option<Table>| {
            if let Some(options) = options
                && let Some(value) = options.raw_get::<Option<AnyUserData>>("scene")?
            {
                let scene = value.borrow::<scenes::SceneHandle>()?;
                if !Rc::ptr_eq(&scene.state, &data) {
                    return Err(mlua::Error::runtime("다른 엔진의 씬입니다."));
                }
                scene.validate_available(lua, &data.borrow())?;
                drop(scene);
                return Ok(value);
            }
            Ok(default_scene.clone())
        })?,
    )?;
    host.set(
        "blocker_at",
        lua.create_function(|lua, (scene, cell): (AnyUserData, Table)| {
            scene.borrow::<scenes::SceneHandle>()?.blocker_at(lua, cell)
        })?,
    )?;
    let data = state.clone();
    let refs = handles.clone();
    host.set(
        "take_pushes",
        lua.create_function(move |lua, ()| {
            let mut state = data.borrow_mut();
            if state.pushes.is_empty() {
                return Ok(None);
            }
            let pushes = lua.create_table()?;
            for (id, shift) in std::mem::take(&mut state.pushes) {
                if !state.placements.contains_key(&id) {
                    continue;
                }
                let delta =
                    lua.create_table_from([("x", shift.x), ("y", shift.y), ("z", shift.z)])?;
                delta.set_readonly(true);
                let event = lua.create_table_from([
                    ("target", mlua::Value::UserData(refs.raw_get(id.as_str())?)),
                    ("delta", mlua::Value::Table(delta)),
                ])?;
                event.set_readonly(true);
                pushes.raw_push(event)?;
            }
            Ok(Some(pushes))
        })?,
    )?;
    let data = state.clone();
    let scene_handles = handles.clone();
    host.set(
        "active_scene",
        lua.create_function(move |lua, previous: Option<AnyUserData>| {
            let id = data.borrow().active_scene;
            if previous.is_some_and(|scene| {
                scene
                    .borrow::<scenes::SceneHandle>()
                    .is_ok_and(|scene| scene.id == id)
            }) {
                return Ok(None);
            }
            lua.create_userdata(scenes::SceneHandle {
                id,
                state: data.clone(),
                handles: scene_handles.clone(),
            })
            .map(Some)
        })?,
    )?;
    let data = state.clone();
    host.set(
        "status",
        lua.create_function(
            move |_,
                  (
                runs,
                signals,
                bindings,
                effects,
                effect_runs,
                effect_cleanups,
                memos,
                memo_runs,
                memo_reads,
            ): (
                usize,
                usize,
                usize,
                usize,
                usize,
                usize,
                usize,
                usize,
                usize,
            )| {
                let mut state = data.borrow_mut();
                state.component_runs = runs;
                state.component_signals = signals;
                state.component_bindings = bindings;
                state.component_effects = effects;
                state.effect_runs = effect_runs;
                state.effect_cleanups = effect_cleanups;
                state.component_memos = memos;
                state.memo_runs = memo_runs;
                state.memo_reads = memo_reads;
                Ok(())
            },
        )?,
    )?;
    let data = state.clone();
    host.set(
        "list_status",
        lua.create_function(
            move |_, (lists, entries, keys): (usize, usize, mlua::LuaString)| {
                let mut state = data.borrow_mut();
                state.component_lists = lists;
                state.list_entries = entries;
                state.list_keys = keys.to_string_lossy();
                Ok(())
            },
        )?,
    )?;
    let data = state.clone();
    host.set(
        "spawn_status",
        lua.create_function(move |_, (active, runs, cleanups): (usize, usize, usize)| {
            let mut state = data.borrow_mut();
            state.component_spawns = active;
            state.spawn_runs = runs;
            state.spawn_cleanups = cleanups;
            Ok(())
        })?,
    )?;
    group::install(lua, &host)?;
    physics::install(lua, &host, state.borrow().owner.clone())?;
    nodes::install(lua, &host, state)?;
    hud::install(lua, &host, state)?;
    let data = state.clone();
    host.set(
        "tween_pending",
        lua.create_function(move |_, pending: bool| {
            data.borrow_mut().tweens_pending = pending;
            Ok(())
        })?,
    )?;
    let data = state.clone();
    host.set(
        "physics_pending",
        lua.create_function(move |_, pending: bool| {
            data.borrow_mut().physics_pending = pending;
            Ok(())
        })?,
    )?;
    let runtime_compiler = mlua::prelude::LuaCompiler::new().set_optimization_level(2);
    let tweens: Function = lua
        .load(include_str!("components/tween.luau"))
        .set_name("tilekit/components/tween.luau")
        .eval()?;
    let tree: Function = lua
        .load(include_str!("components/tree.luau"))
        .set_name("tilekit/components/tree.luau")
        .set_compiler(runtime_compiler.clone())
        .eval()?;
    let grid: Function = lua
        .load(include_str!("components/grid.luau"))
        .set_name("tilekit/components/grid.luau")
        .set_compiler(runtime_compiler.clone())
        .eval()?;
    let physics: Function = lua
        .load(include_str!("components/physics.luau"))
        .set_name("tilekit/components/physics.luau")
        .eval()?;
    super::scenes::install_host(lua, &host, state)?;
    let screens: Function = lua
        .load(include_str!("components/screen.luau"))
        .set_name("tilekit/components/screen.luau")
        .eval()?;
    let ui: Function = lua
        .load(include_str!("components/ui.luau"))
        .set_name("tilekit/components/ui.luau")
        .eval()?;
    let create_hud: Function = lua
        .load(include_str!("components/hud.luau"))
        .set_name("tilekit/components/hud.luau")
        .eval()?;
    let props: Function = lua
        .load(include_str!("components/props.luau"))
        .set_name("tilekit/components/props.luau")
        .eval()?;
    let scene_events: Function = lua
        .load(include_str!("components/scene-events.luau"))
        .set_name("tilekit/components/scene-events.luau")
        .eval()?;
    let chunk_grid: Function = lua
        .load(include_str!("components/chunk-grid.luau"))
        .set_name("tilekit/components/chunk-grid.luau")
        .set_compiler(runtime_compiler.clone())
        .eval()?;
    let bootstrap: Function = lua
        .load(include_str!("components.luau"))
        .set_name("tilekit/components.luau")
        .set_compiler(runtime_compiler)
        .eval()?;
    let (
        api,
        flush,
        close,
        begin_frame,
        tick_tweens,
        dispatch_action,
        dispatch_input,
        screen_focus,
        screen_view,
        animation_handler,
    ): (
        Table,
        Function,
        Function,
        Function,
        Function,
        Function,
        Function,
        Function,
        Function,
        Function,
    ) = bootstrap.call((
        host,
        tree,
        tweens,
        grid,
        physics,
        screens,
        ui,
        create_hud,
        props,
        scene_events,
        chunk_grid,
        blocks::MAX_COORDINATE,
    ))?;
    for pair in api.pairs::<String, mlua::Value>() {
        let (key, value) = pair?;
        engine.set(key, value)?;
    }
    Ok(Runtime {
        flush,
        close,
        begin_frame,
        tick_tweens,
        dispatch_action,
        dispatch_input,
        screen_focus,
        screen_view,
        animation_handler,
    })
}

#[cfg(test)]
#[path = "components/tests.rs"]
mod tests;
