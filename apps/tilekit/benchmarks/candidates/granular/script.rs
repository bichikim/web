mod events;
pub use events::{ClickInput, ClickQueries, RayHit, SurfaceHit};

use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

use bevy::prelude::*;
use futures_channel::oneshot;
use futures_util::{
    FutureExt,
    future::{LocalBoxFuture, Shared},
};
use mlua::{
    AnyUserData, Function, Lua, LuaOptions, RegistryKey, StdLib, Table, UserData, UserDataFields,
    UserDataMethods, VmState, chunk::ChunkMode,
};

const MAX_SOURCE_BYTES: usize = 64 * 1024;
const MAX_MEMORY_BYTES: usize = 8 * 1024 * 1024;
const MAX_INTERRUPTS: u32 = 10_000;
const MAX_COMMANDS: usize = 16;
const MAX_HANDLERS: usize = 16;
// Luau expresses incremental GC granularity in KiB; keep short dispatches from fragmenting a sweep.
const GC_STEP_KIB: i32 = 4;

#[derive(Clone, Debug, PartialEq)]
pub struct BlockDefinition {
    pub id: String,
    pub position: Vec3,
    pub parent: Option<String>,
    pub color: [f32; 3],
}

#[derive(Debug, PartialEq)]
pub struct ColorChange {
    pub target: String,
    pub color: [f32; 3],
}

enum GameCommand {
    Spawn(BlockDefinition),
    SetColor(ColorChange),
}

#[derive(Clone, Copy, PartialEq)]
enum Phase {
    Loading,
    Starting,
    Running,
    Failed,
    Stopping,
    Stopped,
}

struct EventNode {
    header: Table,
    live: BTreeMap<u64, Table>,
    pending: Vec<(u64, Table)>,
    published: bool,
    subscribe_binding: Option<Function>,
    length: usize,
    dirty: bool,
    retired: usize,
    indexed: bool,
}

impl EventNode {
    fn new(header: Table) -> Self {
        Self {
            header,
            live: BTreeMap::new(),
            pending: Vec::new(),
            published: false,
            subscribe_binding: None,
            length: 0,
            dirty: false,
            retired: 0,
            indexed: false,
        }
    }

    fn mark_changed(&mut self, phase: Phase) -> bool {
        if phase == Phase::Starting {
            self.indexed = !self.live.is_empty();
        }
        !std::mem::replace(&mut self.dirty, true)
    }
}

struct HostState {
    phase: Phase,
    commands: Vec<GameCommand>,
    blocks: BTreeSet<String>,
    parents: BTreeMap<String, String>,
    event_nodes: BTreeMap<String, EventNode>,
    active_handlers: usize,
    dirty_nodes: Vec<String>,
    empty_subscriptions: Table,
    dispatch_plan: Option<(String, Rc<events::DispatchPlan>)>,
    handler_query: Option<(String, bool)>,
    routes_dirty: bool,
    next_subscription: u64,
}

impl HostState {
    fn plan(&mut self, lua: &Lua, target: &str) -> mlua::Result<Rc<events::DispatchPlan>> {
        if !self.blocks.contains(target) {
            return Err(mlua::Error::runtime("존재하지 않는 블록입니다."));
        }
        if let Some((cached_target, plan)) = &self.dispatch_plan
            && cached_target == target
        {
            return Ok(plan.clone());
        }
        let entries: Vec<_> =
            std::iter::successors(Some(target), |id| self.parents.get(*id).map(String::as_str))
                .filter_map(|id| {
                    self.event_nodes
                        .get(id)
                        .filter(|group| !group.live.is_empty())
                        .map(|group| &group.header)
                })
                .collect();
        let nodes = lua.create_sequence_from(entries)?;
        nodes.set_readonly(true);
        let plan = Rc::new(events::DispatchPlan { nodes });
        self.dispatch_plan = Some((target.to_string(), plan.clone()));
        Ok(plan)
    }

    fn refresh_routes(&mut self) {
        if !self.routes_dirty {
            return;
        }
        let mut changed = false;
        for id in &self.dirty_nodes {
            let group = self.event_nodes.get_mut(id).unwrap();
            let indexed = !group.live.is_empty();
            changed |= group.indexed != indexed;
            group.indexed = indexed;
        }
        self.routes_dirty = false;
        if changed {
            self.dispatch_plan = None;
            self.handler_query = None;
        }
    }

    fn refresh_subscriptions(&mut self, lua: &Lua, compact: &Function) -> mlua::Result<()> {
        self.refresh_routes();
        // Publish only at dispatch boundaries; keep queue storage for the next update.
        let mut dirty = std::mem::take(&mut self.dirty_nodes);
        for id in dirty.drain(..) {
            let group = self.event_nodes.get_mut(&id).unwrap();
            let node = &group.header;
            if group.live.is_empty() {
                if group.published {
                    node.raw_set("subscriptions", &self.empty_subscriptions)?;
                }
                group.pending.clear();
                group.published = false;
                group.length = 0;
                group.retired = 0;
            } else if !group.published {
                group.length = group.pending.len();
                let slots =
                    lua.create_sequence_from(group.pending.drain(..).map(|(_, slot)| slot))?;
                node.raw_set("subscriptions", &slots)?;
                group.published = true;
                group.retired = 0;
            } else if group.length == 1 && group.retired == 1 && group.pending.len() == 1 {
                let (_, slot) = group.pending.pop().unwrap();
                let slots: Table = node.raw_get("subscriptions")?;
                slots.raw_seti(1, slot)?;
                group.retired = 0;
            } else {
                let mut slots: Table = node.raw_get("subscriptions")?;
                if group.retired > 0 && group.retired >= group.length.div_ceil(2) {
                    slots = compact.call(slots)?;
                    node.raw_set("subscriptions", &slots)?;
                    group.length -= group.retired;
                    group.retired = 0;
                }
                for (_, slot) in group.pending.drain(..) {
                    group.length += 1;
                    slots.raw_seti(group.length, slot)?;
                }
            }
            group.dirty = false;
        }
        self.dirty_nodes = dirty;
        Ok(())
    }
}

#[derive(Clone)]
struct BlockHandle {
    id: String,
    state: Rc<RefCell<HostState>>,
}

impl UserData for BlockHandle {
    fn add_methods<M: UserDataMethods<Self>>(methods: &mut M) {
        methods.add_meta_method(mlua::MetaMethod::Eq, |_, block, other: AnyUserData| {
            Ok(other
                .borrow::<BlockHandle>()
                .is_ok_and(|other| block.id == other.id && Rc::ptr_eq(&block.state, &other.state)))
        });
    }

    fn add_fields<F: UserDataFields<Self>>(fields: &mut F) {
        fields.add_field_method_get("id", |_, block| Ok(block.id.clone()));
        fields.add_field_method_get("set_color", |lua, block| {
            let block = block.clone();
            lua.create_function(move |_, color: Table| {
                let mut state = block.state.borrow_mut();
                if !matches!(state.phase, Phase::Starting | Phase::Running) {
                    return Err(mlua::Error::runtime("스크립트가 실행 중이 아닙니다."));
                }
                if !state.blocks.contains(&block.id) {
                    return Err(mlua::Error::runtime("존재하지 않는 블록입니다."));
                }
                push_command(
                    &mut state.commands,
                    GameCommand::SetColor(ColorChange {
                        target: block.id.clone(),
                        color: validate_color(read_vector(color)?)?,
                    }),
                )
            })
        });
        // Bind the receiver so Luau can use block.subscribe(...) with dot syntax.
        fields.add_field_method_get("subscribe", |lua, block| {
            let state = block.state.borrow();
            if let Some(function) = state
                .event_nodes
                .get(&block.id)
                .and_then(|node| node.subscribe_binding.as_ref())
            {
                return Ok(function.clone());
            }
            let cache = state.phase == Phase::Running;
            drop(state);
            let receiver = block.clone();
            let function =
                lua.create_function(move |lua, (event, handler): (String, Function)| {
                    let mut state = receiver.state.borrow_mut();
                    if !matches!(state.phase, Phase::Starting | Phase::Running) {
                        return Err(mlua::Error::runtime("스크립트가 실행 중이 아닙니다."));
                    }
                    if event != "click" {
                        return Err(mlua::Error::runtime(
                            "현재 지원하는 블록 이벤트는 click입니다.",
                        ));
                    }
                    if state.active_handlers >= MAX_HANDLERS {
                        return Err(mlua::Error::runtime(
                            "이벤트 핸들러는 16개까지 등록할 수 있습니다.",
                        ));
                    }
                    let subscription = state.next_subscription;
                    state.next_subscription = subscription
                        .checked_add(1)
                        .ok_or_else(|| mlua::Error::runtime("구독 ID 범위를 초과했습니다."))?;
                    let slot = lua.create_sequence_from([handler])?;
                    let owner = receiver.clone();
                    let dispose = lua.create_function(move |_, ()| {
                        let mut state = owner.state.borrow_mut();
                        let phase = state.phase;
                        if let Some(group) = state.event_nodes.get_mut(&owner.id)
                            && let Some(slot) = group.live.remove(&subscription)
                        {
                            slot.raw_set(1, mlua::Nil)?;
                            if let Some(index) =
                                group.pending.iter().position(|(id, _)| *id == subscription)
                            {
                                group.pending.remove(index);
                            } else {
                                group.retired += 1;
                            }
                            let enqueue = group.mark_changed(phase);
                            state.active_handlers -= 1;
                            if enqueue {
                                state.dirty_nodes.push(owner.id.clone());
                            }
                            state.routes_dirty |= phase != Phase::Starting;
                        }
                        Ok(())
                    })?;
                    let phase = state.phase;
                    let group = state.event_nodes.get_mut(&receiver.id).unwrap();
                    group.live.insert(subscription, slot.clone());
                    group.pending.push((subscription, slot));
                    let enqueue = group.mark_changed(phase);
                    state.active_handlers += 1;
                    if enqueue {
                        state.dirty_nodes.push(receiver.id.clone());
                    }
                    state.routes_dirty |= phase != Phase::Starting;
                    Ok(dispose)
                })?;
            if cache && let Some(node) = block.state.borrow_mut().event_nodes.get_mut(&block.id) {
                node.subscribe_binding = Some(function.clone());
            }
            Ok(function)
        });
    }
}

pub struct GameScript {
    lua: Lua,
    handles: Table,
    dispatch: Function,
    compact: Function,
    entry: Option<RegistryKey>,
    cleanup: Option<RegistryKey>,
    shutdown: Option<ShutdownFuture>,
    frames: Rc<RefCell<Vec<oneshot::Sender<()>>>>,
    state: Rc<RefCell<HostState>>,
    interrupts: Rc<Cell<u32>>,
}

pub type ScriptHandle = Rc<RefCell<GameScript>>;
pub type ShutdownFuture = Shared<LocalBoxFuture<'static, Result<(), String>>>;

impl GameScript {
    pub fn new(source: String) -> Result<Self, String> {
        if source.len() > MAX_SOURCE_BYTES {
            return Err("스크립트 크기는 64 KiB 이하여야 합니다.".into());
        }
        Self::load(&source).map_err(|error| error.to_string())
    }

    fn load(source: &str) -> mlua::Result<Self> {
        let lua = Lua::new_with(StdLib::NONE, LuaOptions::default())?;
        lua.set_memory_limit(MAX_MEMORY_BYTES)?;
        lua.gc_set_mode(mlua::state::GcMode::Incremental(
            mlua::state::GcIncParams::default().step_size(GC_STEP_KIB),
        ));
        // Luau table.freeze rejects protected metatables; retain the existing host-side freeze contract.
        let attach = lua.create_function(|_, (event, metatable): (Table, Table)| {
            event.set_metatable(Some(metatable))?;
            event.set_readonly(true);
            Ok(event)
        })?;
        let bootstrap: Function = lua
            .load(include_str!("script/dispatch.luau"))
            .set_name("tilekit/dispatch.luau")
            .set_mode(ChunkMode::Text)
            .eval()?;
        let dispatch = bootstrap.call(attach)?;
        let compact = lua
            .load(include_str!("script/compact.luau"))
            .set_name("tilekit/compact.luau")
            .set_mode(ChunkMode::Text)
            .eval()?;
        let interrupts = Rc::new(Cell::new(0));
        let interrupt_count = interrupts.clone();
        lua.set_interrupt(move |_| {
            interrupt_count.set(interrupt_count.get() + 1);
            if interrupt_count.get() > MAX_INTERRUPTS {
                return Err(mlua::Error::runtime("스크립트 실행 예산을 초과했습니다."));
            }
            Ok(VmState::Continue)
        });
        let empty_subscriptions = lua.create_table()?;
        empty_subscriptions.set_readonly(true);
        let state = Rc::new(RefCell::new(HostState {
            phase: Phase::Loading,
            commands: Vec::new(),
            blocks: BTreeSet::new(),
            parents: BTreeMap::new(),
            event_nodes: BTreeMap::new(),
            active_handlers: 0,
            dirty_nodes: Vec::with_capacity(MAX_COMMANDS),
            empty_subscriptions,
            dispatch_plan: None,
            handler_query: None,
            routes_dirty: false,
            next_subscription: 1,
        }));
        let engine = lua.create_table()?;
        let frames = Rc::new(RefCell::new(Vec::new()));
        let frame_requests = frames.clone();
        let frame_state = state.clone();
        engine.set(
            "next_frame",
            lua.create_async_function(move |_, ()| {
                let frames = frame_requests.clone();
                let state = frame_state.clone();
                async move {
                    if state.borrow().phase != Phase::Stopping {
                        return Err(mlua::Error::runtime(
                            "현재 next_frame은 종료 콜백에서만 사용할 수 있습니다.",
                        ));
                    }
                    let (complete, waiting) = oneshot::channel();
                    frames.borrow_mut().push(complete);
                    waiting.await.map_err(mlua::Error::external)
                }
            })?,
        )?;
        let handles = lua.create_table()?;
        let spawn_handles = handles.clone();
        let spawn_state = state.clone();
        engine.set(
            "spawn_block",
            lua.create_function(move |lua, options: Table| {
                let mut state = spawn_state.borrow_mut();
                if state.phase != Phase::Starting {
                    return Err(mlua::Error::runtime(
                        "블록 생성은 진입 함수에서만 허용합니다.",
                    ));
                }
                let position = Vec3::from_array(read_vector(options.get("position")?)?);
                if !position.is_finite() || position.abs().max_element() > 100.0 {
                    return Err(mlua::Error::runtime(
                        "블록 위치가 허용 범위를 벗어났습니다.",
                    ));
                }
                let parent: Option<AnyUserData> = options.get("parent")?;
                let parent = parent
                    .map(|value| {
                        let parent = value.borrow::<BlockHandle>()?;
                        if !Rc::ptr_eq(&parent.state, &spawn_state)
                            || !state.blocks.contains(&parent.id)
                        {
                            return Err(mlua::Error::runtime("부모 블록이 존재하지 않습니다."));
                        }
                        Ok(parent.id.clone())
                    })
                    .transpose()?;
                let id = format!("block-{}", state.blocks.len() + 1);
                let definition = BlockDefinition {
                    id: id.clone(),
                    position,
                    parent: parent.clone(),
                    color: validate_color(read_vector(options.get("color")?)?)?,
                };
                push_command(&mut state.commands, GameCommand::Spawn(definition))?;
                state.blocks.insert(id.clone());
                if let Some(parent) = parent {
                    state.parents.insert(id.clone(), parent);
                }
                let handle = lua.create_userdata(BlockHandle {
                    id: id.clone(),
                    state: spawn_state.clone(),
                })?;
                let node = lua.create_table_from([
                    ("current_target", mlua::Value::UserData(handle.clone())),
                    (
                        "subscriptions",
                        mlua::Value::Table(state.empty_subscriptions.clone()),
                    ),
                ])?;
                state.event_nodes.insert(id.clone(), EventNode::new(node));
                spawn_handles.raw_set(id, handle.clone())?;
                Ok(handle)
            })?,
        )?;
        engine.set_readonly(true);
        let globals = lua.globals();
        let keys = globals
            .pairs::<String, mlua::Value>()
            .map(|pair| pair.map(|(key, _)| key))
            .collect::<mlua::Result<Vec<_>>>()?;
        for key in keys {
            globals.set(key, mlua::Nil)?;
        }
        globals.set("engine", engine)?;
        lua.sandbox(true)?;
        let entry: Function = lua
            .load(source)
            .set_name("assets/block.luau")
            .set_mode(ChunkMode::Text)
            .eval()?;
        let entry = Some(lua.create_registry_value(entry)?);
        Ok(Self {
            lua,
            handles,
            dispatch,
            compact,
            entry,
            cleanup: None,
            shutdown: None,
            frames,
            state,
            interrupts,
        })
    }

    pub fn spawn(&mut self) -> Result<Vec<BlockDefinition>, String> {
        let key = self
            .entry
            .take()
            .ok_or("진입 함수는 한 번만 실행할 수 있습니다.")?;
        let result = (|| -> mlua::Result<Vec<BlockDefinition>> {
            let entry: Function = self.lua.registry_value(&key)?;
            self.lua.remove_registry_value(key)?;
            self.interrupts.set(0);
            self.state.borrow_mut().phase = Phase::Starting;
            let cleanup: Option<Function> = entry.call(())?;
            self.cleanup = cleanup
                .map(|function| self.lua.create_registry_value(function))
                .transpose()?;
            let mut state = self.state.borrow_mut();
            let blocks = initial_blocks(state.commands.drain(..).collect())?;
            if blocks.is_empty() {
                return Err(mlua::Error::runtime(
                    "진입 함수에서 블록을 하나 이상 생성해야 합니다.",
                ));
            }
            state.phase = Phase::Running;
            Ok(blocks)
        })();
        self.finish(result)
    }

    pub fn click(
        &mut self,
        input: ClickInput,
        queries: ClickQueries<'_>,
    ) -> Result<Vec<ColorChange>, String> {
        if self.state.borrow().phase != Phase::Running {
            return Err("스크립트가 실행 중이 아닙니다.".into());
        }
        let result = (|| -> mlua::Result<Vec<ColorChange>> {
            self.interrupts.set(0);
            let path = {
                let mut state = self.state.borrow_mut();
                state.refresh_subscriptions(&self.lua, &self.compact)?;
                state.plan(&self.lua, &input.target)?
            };
            events::dispatch(
                &self.lua,
                &self.state,
                &self.handles,
                &self.dispatch,
                input,
                path,
                queries,
            )?;
            self.state
                .borrow_mut()
                .commands
                .drain(..)
                .map(|command| match command {
                    GameCommand::SetColor(change) => Ok(change),
                    GameCommand::Spawn(_) => {
                        Err(mlua::Error::runtime("클릭에서는 색상 변경만 허용합니다."))
                    }
                })
                .collect()
        })();
        self.finish(result)
    }

    pub fn has_click_handler(&self, target: &str) -> bool {
        let mut state = self.state.borrow_mut();
        if state.phase != Phase::Running || state.active_handlers == 0 {
            return false;
        }
        state.refresh_routes();
        if let Some((cached_target, subscribed)) = &state.handler_query
            && cached_target == target
        {
            return *subscribed;
        }
        let subscribed = std::iter::successors(Some(target), |id| {
            state.parents.get(*id).map(String::as_str)
        })
        .any(|id| {
            state
                .event_nodes
                .get(id)
                .is_some_and(|group| !group.live.is_empty())
        });
        state.handler_query = Some((target.to_string(), subscribed));
        subscribed
    }

    pub fn shutdown(&mut self) -> ShutdownFuture {
        if let Some(future) = &self.shutdown {
            return future.clone();
        }
        self.state.borrow_mut().phase = Phase::Stopping;
        self.interrupts.set(0);
        let key = self.cleanup.take();
        let lua = self.lua.clone();
        let state = self.state.clone();
        let frames = self.frames.clone();
        let handles = self.handles.clone();
        let future = async move {
            let result = async {
                if let Some(key) = key {
                    let cleanup: Function = lua.registry_value(&key)?;
                    lua.remove_registry_value(key)?;
                    cleanup.call_async::<()>(()).await?;
                }
                Ok::<(), mlua::Error>(())
            }
            .await;
            let cleared = handles.clear();
            let result = result.and(cleared);
            let mut state = state.borrow_mut();
            state.commands.clear();
            state.dispatch_plan = None;
            state.handler_query = None;
            state.dirty_nodes.clear();
            state.event_nodes.clear();
            state.active_handlers = 0;
            state.blocks.clear();
            state.phase = Phase::Stopped;
            frames.borrow_mut().clear();
            lua.expire_registry_values();
            result.map_err(|error| error.to_string())
        }
        .boxed_local()
        .shared();
        self.shutdown = Some(future.clone());
        future
    }

    pub fn shutdown_result(&self) -> Option<Result<(), String>> {
        self.shutdown
            .as_ref()
            .and_then(|future| future.peek().cloned())
    }

    pub fn advance_frame(&self) {
        for complete in self.frames.borrow_mut().drain(..) {
            let _ = complete.send(());
        }
    }

    fn finish<T>(&self, result: mlua::Result<T>) -> Result<T, String> {
        result.map_err(|error| {
            // Captured Lua values cannot be rolled back. Stop this script after an error.
            let mut state = self.state.borrow_mut();
            state.commands.clear();
            state.dispatch_plan = None;
            state.handler_query = None;
            state.dirty_nodes.clear();
            state.event_nodes.clear();
            state.active_handlers = 0;
            state.phase = Phase::Failed;
            error.to_string()
        })
    }
}

impl Drop for GameScript {
    fn drop(&mut self) {
        if self.shutdown_result().is_none()
            && let Some(Err(error)) = self.shutdown().now_or_never()
        {
            crate::report_error(&error);
        }
        self.frames.borrow_mut().clear();
        let mut state = self.state.borrow_mut();
        state.dispatch_plan = None;
        state.handler_query = None;
        state.dirty_nodes.clear();
        state.event_nodes.clear();
        state.active_handlers = 0;
    }
}

fn initial_blocks(commands: Vec<GameCommand>) -> mlua::Result<Vec<BlockDefinition>> {
    commands
        .into_iter()
        .try_fold(Vec::new(), |mut blocks, command| {
            match command {
                GameCommand::Spawn(block) => blocks.push(block),
                GameCommand::SetColor(change) => {
                    let block = blocks
                        .iter_mut()
                        .find(|block| block.id == change.target)
                        .ok_or_else(|| mlua::Error::runtime("존재하지 않는 블록입니다."))?;
                    block.color = change.color;
                }
            }
            Ok(blocks)
        })
}

fn read_vector(table: Table) -> mlua::Result<[f32; 3]> {
    if table.raw_len() != 3 {
        return Err(mlua::Error::runtime(
            "위치와 색상은 성분 3개로 지정해야 합니다.",
        ));
    }
    Ok([table.raw_get(1)?, table.raw_get(2)?, table.raw_get(3)?])
}

fn validate_color(color: [f32; 3]) -> mlua::Result<[f32; 3]> {
    if color
        .iter()
        .all(|value| value.is_finite() && (0.0..=1.0).contains(value))
    {
        Ok(color)
    } else {
        Err(mlua::Error::runtime("색상 성분은 0에서 1 사이여야 합니다."))
    }
}

fn push_command(commands: &mut Vec<GameCommand>, command: GameCommand) -> mlua::Result<()> {
    if commands.len() >= MAX_COMMANDS {
        return Err(mlua::Error::runtime("이벤트당 명령은 16개까지 허용합니다."));
    }
    commands.push(command);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn click(script: &mut GameScript, target: &str) -> Result<Vec<ColorChange>, String> {
        let mut local = |_: &str, point| Ok(point);
        let mut raycast = || Ok(Vec::new());
        script.click(
            ClickInput {
                target: target.into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::ZERO,
                hit: None,
            },
            ClickQueries {
                local_position: &mut local,
                raycast_all: &mut raycast,
            },
        )
    }

    #[test]
    fn click_bubbles_to_ancestors_with_a_stable_original_target() {
        let mut script = GameScript::new(r#"return function()
            local root = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local parent = engine.spawn_block({parent = root, position = {2, 0, 0}, color = {0, 0, 0}})
            local child = engine.spawn_block({parent = parent, position = {2, 0, 0}, color = {0, 0, 0}})
            child.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= child then missing_function() end
                event.current_target.set_color({1, 0, 0})
            end)
            parent.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= parent then missing_function() end
                event.current_target.set_color({0, 1, 0})
            end)
            root.subscribe("click", function(event)
                if event.target ~= child or event.current_target ~= root then missing_function() end
                event.current_target.set_color({0, 0, 1})
            end)
        end"#.into()).unwrap();
        let blocks = script.spawn().unwrap();
        assert_eq!(blocks[2].parent.as_deref(), Some("block-2"));
        let changes = click(&mut script, "block-3").unwrap();
        assert_eq!(
            changes
                .iter()
                .map(|change| change.target.as_str())
                .collect::<Vec<_>>(),
            vec!["block-3", "block-2", "block-1"]
        );
    }

    #[test]
    fn stopping_propagation_keeps_siblings_but_skips_parents() {
        let mut script = GameScript::new(r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local child = engine.spawn_block({parent = parent, position = {2, 0, 0}, color = {0, 0, 0}})
            child.subscribe("click", function(event) event.stop_propagation(); child.set_color({1, 0, 0}) end)
            child.subscribe("click", function() child.set_color({0, 1, 0}) end)
            parent.subscribe("click", function() missing_function() end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        assert_eq!(click(&mut script, "block-2").unwrap().len(), 2);
    }

    #[test]
    fn ancestor_without_a_child_subscription_receives_the_click() {
        let mut script = GameScript::new(
            r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            engine.spawn_block({parent = parent, position = {2, 0, 0}, color = {0, 0, 0}})
            parent.subscribe("click", function(event) event.current_target.set_color({0, 1, 0}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert_eq!(click(&mut script, "block-2").unwrap()[0].target, "block-1");
    }

    #[test]
    fn click_queries_are_lazy_cached_and_expire_after_the_callback() {
        let mut script = GameScript::new(r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local previous
            block.subscribe("click", function(event)
                if previous then local expired = previous.local_position end
                if event.button ~= "secondary" or event.screen_position.x ~= 20 then missing_function() end
                if event.hit ~= event.hit or event.hit.position.z ~= 3 then missing_function() end
                if event.local_position ~= event.local_position or event.local_position.x ~= 2 then missing_function() end
                if event.raycast_all() ~= event.raycast_all() or event.raycast_all()[1].target.id ~= block.id then missing_function() end
                previous = event
            end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        let local_calls = Cell::new(0);
        let ray_calls = Cell::new(0);
        let mut local = |_: &str, point: Vec3| {
            local_calls.set(local_calls.get() + 1);
            Ok(point + Vec3::X)
        };
        let mut raycast = || {
            ray_calls.set(ray_calls.get() + 1);
            Ok(vec![RayHit {
                target: "block-1".into(),
                hit: SurfaceHit {
                    position: Some(Vec3::ONE),
                    normal: Some(Vec3::Y),
                    distance: 1.0,
                },
            }])
        };
        let input = ClickInput {
            target: "block-1".into(),
            button: bevy::picking::pointer::PointerButton::Secondary,
            screen_position: Vec2::new(20.0, 30.0),
            hit: Some(SurfaceHit {
                position: Some(Vec3::new(1.0, 2.0, 3.0)),
                normal: Some(Vec3::Y),
                distance: 4.0,
            }),
        };
        script
            .click(
                input,
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )
            .unwrap();
        assert_eq!(local_calls.get(), 1);
        assert_eq!(ray_calls.get(), 1);
        assert!(click(&mut script, "block-1").is_err());
    }

    #[test]
    fn ancestor_route_tracks_subscription_membership_changes() {
        let mut script = GameScript::new(
            r#"return function()
            local root = engine.spawn_block({position={0,0,0},color={0,0,0}})
            local middle = engine.spawn_block({parent=root,position={0,0,0},color={0,0,0}})
            engine.spawn_block({parent=middle,position={0,0,0},color={0,0,0}})
            local added = false
            root.subscribe("click", function()
                root.set_color({1,0,0})
                if not added then
                    added = true
                    local dispose
                    dispose = middle.subscribe("click", function(event)
                        event.current_target.set_color({0,1,0})
                        dispose()
                    end)
                end
            end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        for expected in [vec!["block-1"], vec!["block-2", "block-1"], vec!["block-1"]] {
            assert!(script.has_click_handler("block-3"));
            let actual: Vec<_> = click(&mut script, "block-3")
                .unwrap()
                .into_iter()
                .map(|change| change.target)
                .collect();
            assert_eq!(actual, expected);
        }
    }

    #[test]
    fn negative_ancestor_queries_refresh_after_cross_branch_changes() {
        let mut script = GameScript::new(
            r#"return function()
            local root=engine.spawn_block({position={0,0,0},color={0,0,0}})
            engine.spawn_block({parent=root,position={0,0,0},color={0,0,0}})
            local other=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local dispose
            other.subscribe("click",function()
                if dispose then dispose(); dispose=nil
                else dispose=root.subscribe("click",function() root.set_color({1,0,0}) end) end
            end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(!script.has_click_handler("block-2"));
        assert!(!script.has_click_handler("block-2"));
        click(&mut script, "block-3").unwrap();
        assert!(script.has_click_handler("block-2"));
        assert_eq!(click(&mut script, "block-2").unwrap().len(), 1);
        click(&mut script, "block-3").unwrap();
        assert!(!script.has_click_handler("block-2"));
        assert!(!script.has_click_handler("block-2"));
        click(&mut script, "block-3").unwrap();
        assert!(script.has_click_handler("block-2"));
    }

    #[test]
    fn cancelling_a_middle_pending_subscription_preserves_registration_order() {
        let mut script = GameScript::new(
            r#"return function()
            local block=engine.spawn_block({position={0,0,0},color={0,0,0}})
            block.subscribe("click",function() block.set_color({1,0,0}) end)
            local dispose=block.subscribe("click",function() missing_callback() end)
            block.subscribe("click",function() block.set_color({0,0,1}) end)
            block.subscribe("click",function() block.set_color({1,1,0}) end)
            dispose()
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        let colors: Vec<_> = click(&mut script, "block-1")
            .unwrap()
            .into_iter()
            .map(|change| change.color)
            .collect();
        assert_eq!(
            colors,
            vec![[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [1.0, 1.0, 0.0]]
        );
    }

    #[test]
    fn cancelling_an_initial_ancestor_subscription_keeps_future_queries_current() {
        let mut script = GameScript::new(
            r#"return function()
            local root=engine.spawn_block({position={0,0,0},color={0,0,0}})
            engine.spawn_block({parent=root,position={0,0,0},color={0,0,0}})
            local other=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local dispose=root.subscribe("click",function() missing_callback() end)
            dispose()
            other.subscribe("click",function()
                root.subscribe("click",function() root.set_color({1,0,0}) end)
            end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(!script.has_click_handler("block-2"));
        click(&mut script, "block-3").unwrap();
        assert!(script.has_click_handler("block-2"));
        assert_eq!(
            click(&mut script, "block-2").unwrap()[0].color,
            [1.0, 0.0, 0.0]
        );
    }

    #[test]
    fn captured_subscribe_remains_bound_after_reading_another_blocks_method() {
        let mut script = GameScript::new(
            r#"return function()
            local first=engine.spawn_block({position={0,0,0},color={0,0,0}})
            local subscribe=first.subscribe
            local second=engine.spawn_block({position={1,0,0},color={0,0,0}})
            second.subscribe("click",function(event) event.target.set_color({0,0,1}) end)
            subscribe("click",function(event) event.target.set_color({1,0,0}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert_eq!(
            click(&mut script, "block-1").unwrap(),
            vec![ColorChange {
                target: "block-1".into(),
                color: [1.0, 0.0, 0.0]
            }]
        );
        assert_eq!(
            click(&mut script, "block-2").unwrap(),
            vec![ColorChange {
                target: "block-2".into(),
                color: [0.0, 0.0, 1.0]
            }]
        );
    }

    #[test]
    fn repeated_rebinding_preserves_order_and_bounds_retired_slots() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            block.subscribe("click", function() block.set_color({1, 0, 0}) end)
            local dispose
            local function changing()
                block.set_color({0, 1, 0})
                dispose()
                dispose = block.subscribe("click", changing)
            end
            dispose = block.subscribe("click", changing)
            block.subscribe("click", function() block.set_color({0, 0, 1}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        for index in 0..64 {
            let colors: Vec<_> = click(&mut script, "block-1")
                .unwrap()
                .into_iter()
                .map(|change| change.color)
                .collect();
            let expected = if index == 0 {
                vec![[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
            } else {
                vec![[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, 1.0, 0.0]]
            };
            assert_eq!(colors, expected);
            let state = script.state.borrow();
            let slots: Table = state.event_nodes["block-1"]
                .header
                .raw_get("subscriptions")
                .unwrap();
            assert!(slots.raw_len() <= 6, "retired slots grew without bound");
        }
    }

    #[test]
    fn disposed_unpublished_subscriptions_never_run() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            for index = 1, 64 do
                local dispose = block.subscribe("click", function() missing_function() end)
                dispose()
                dispose()
            end
            block.subscribe("click", function() block.set_color({0, 1, 0}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert_eq!(
            click(&mut script, "block-1").unwrap()[0].color,
            [0.0, 1.0, 0.0]
        );
        assert_eq!(
            click(&mut script, "block-1").unwrap()[0].color,
            [0.0, 1.0, 0.0]
        );
    }

    #[test]
    fn subscription_changes_are_visible_across_targets_only_on_the_next_click() {
        let mut script = GameScript::new(r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local first = engine.spawn_block({parent = parent, position = {1, 0, 0}, color = {0, 0, 0}})
            local second = engine.spawn_block({parent = parent, position = {-1, 0, 0}, color = {0, 0, 0}})
            local visits = 0
            local saved
            local dispose = parent.subscribe("click", function() parent.set_color({1, 0, 0}) end)
            first.subscribe("click", function(event)
                visits += 1
                if not saved then saved = event end
                if visits == 2 then
                    dispose()
                    parent.subscribe("click", function() parent.set_color({0, 1, 0}) end)
                end
            end)
            second.subscribe("click", function()
                if saved.target ~= first or saved.current_target ~= first then missing_function() end
            end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        assert_eq!(
            click(&mut script, "block-2").unwrap()[0].color,
            [1.0, 0.0, 0.0]
        );
        assert_eq!(
            click(&mut script, "block-3").unwrap()[0].color,
            [1.0, 0.0, 0.0]
        );
        assert!(click(&mut script, "block-2").unwrap().is_empty());
        assert_eq!(
            click(&mut script, "block-3").unwrap()[0].color,
            [0.0, 1.0, 0.0]
        );
    }

    #[test]
    fn event_fields_cannot_be_reassigned() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            block.subscribe("click", function(event) event.current_target = nil end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(click(&mut script, "block-1").is_err());
    }

    #[test]
    fn escaped_child_queries_cannot_run_in_a_parent_callback() {
        for access in [
            "saved.stop_propagation()",
            "saved.raycast_all()",
            "local value = saved.event.hit",
            "local value = saved.event.local_position",
        ] {
            let mut script = GameScript::new(format!(r#"return function()
                local parent = engine.spawn_block({{position = {{0, 0, 0}}, color = {{0, 0, 0}}}})
                local child = engine.spawn_block({{parent = parent, position = {{1, 0, 0}}, color = {{0, 0, 0}}}})
                local saved
                child.subscribe("click", function(event)
                    saved = {{event = event, stop_propagation = event.stop_propagation, raycast_all = event.raycast_all}}
                    child.set_color({{1, 0, 0}})
                end)
                parent.subscribe("click", function() {access} end)
            end"#)).unwrap();
            script.spawn().unwrap();
            assert!(click(&mut script, "block-2").is_err(), "{access}");
            assert!(script.state.borrow().commands.is_empty());
        }
    }

    #[test]
    fn bubbling_preserves_event_values_and_caches_queries_per_target() {
        let mut script = GameScript::new(r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local child = engine.spawn_block({parent = parent, position = {1, 0, 0}, color = {0, 0, 0}})
            local saved, hit, rays, point
            child.subscribe("click", function(event)
                saved, hit, rays, point = event, event.hit, event.raycast_all(), event.local_position
                if point.x ~= 2 or event.local_position ~= point then missing_function() end
            end)
            child.subscribe("click", function(event)
                if event ~= saved or event.local_position ~= point then missing_function() end
            end)
            parent.subscribe("click", function(event)
                if saved.target ~= child or saved.current_target ~= child then missing_function() end
                if saved.button ~= "primary" or saved.screen_position.x ~= 20 then missing_function() end
                if event.current_target ~= parent or event.hit ~= hit or event.raycast_all() ~= rays then missing_function() end
                if event.local_position.x ~= 1 or event.local_position == point then missing_function() end
                parent.set_color({0, 1, 0})
            end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        let local_calls = Cell::new(0);
        let ray_calls = Cell::new(0);
        let mut local = |id: &str, _: Vec3| {
            local_calls.set(local_calls.get() + 1);
            Ok(Vec3::new(if id == "block-1" { 1.0 } else { 2.0 }, 0.0, 0.0))
        };
        let mut raycast = || {
            ray_calls.set(ray_calls.get() + 1);
            Ok(Vec::new())
        };
        let changes = script
            .click(
                ClickInput {
                    target: "block-2".into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::new(20.0, 30.0),
                    hit: Some(SurfaceHit {
                        position: Some(Vec3::ONE),
                        normal: Some(Vec3::Y),
                        distance: 1.0,
                    }),
                },
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )
            .unwrap();
        assert_eq!(local_calls.get(), 2);
        assert_eq!(ray_calls.get(), 1);
        assert_eq!(changes[0].target, "block-1");
    }

    #[test]
    fn unused_queries_do_not_run_and_event_values_are_readonly() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            block.subscribe("click", function(event) event.screen_position.x = 12 end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        let mut local = |_: &str, _: Vec3| -> Result<Vec3, String> { panic!("unused local query") };
        let mut raycast = || -> Result<Vec<RayHit>, String> { panic!("unused ray query") };
        let input = ClickInput {
            target: "block-1".into(),
            button: bevy::picking::pointer::PointerButton::Primary,
            screen_position: Vec2::ZERO,
            hit: None,
        };
        assert!(
            script
                .click(
                    input,
                    ClickQueries {
                        local_position: &mut local,
                        raycast_all: &mut raycast
                    }
                )
                .is_err()
        );
    }

    #[test]
    fn subscription_changes_during_bubbling_take_effect_on_the_next_event() {
        let mut script = GameScript::new(r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local child = engine.spawn_block({parent = parent, position = {2, 0, 0}, color = {0, 0, 0}})
            local dispose = parent.subscribe("click", function() missing_function() end)
            local first = true
            child.subscribe("click", function()
                child.set_color({1, 0, 0})
                if first then
                    first = false
                    dispose()
                    parent.subscribe("click", function() parent.set_color({0, 1, 0}) end)
                end
            end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        assert_eq!(click(&mut script, "block-2").unwrap().len(), 1);
        let changes = click(&mut script, "block-2").unwrap();
        assert_eq!(changes.len(), 2);
        assert_eq!(changes[1].target, "block-1");
    }

    #[test]
    fn an_ancestor_error_discards_commands_from_the_entire_chain() {
        let mut script = GameScript::new(r#"return function()
            local parent = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 0}})
            local child = engine.spawn_block({parent = parent, position = {2, 0, 0}, color = {0, 0, 0}})
            child.subscribe("click", function() child.set_color({1, 0, 0}) end)
            parent.subscribe("click", function() missing_function() end)
        end"#.into()).unwrap();
        script.spawn().unwrap();
        assert!(click(&mut script, "block-2").is_err());
        assert!(script.state.borrow().commands.is_empty());
    }

    #[test]
    fn an_invalid_parent_is_rejected_before_spawning_the_world() {
        let mut script = GameScript::new(
            r#"return function()
            engine.spawn_block({parent = "block-1", position = {0, 0, 0}, color = {0, 0, 0}})
        end"#
                .into(),
        )
        .unwrap();
        assert!(script.spawn().is_err());
    }

    #[test]
    fn shutdown_waits_for_rust_future_and_shares_one_cleanup_result() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            local dispose = block.subscribe("click", function() end)
            return function()
                record_cleanup()
                engine.next_frame()
                dispose()
            end
        end"#
                .into(),
        )
        .unwrap();
        let calls = Rc::new(Cell::new(0));
        let output = calls.clone();
        script
            .lua
            .globals()
            .set(
                "record_cleanup",
                script
                    .lua
                    .create_function(move |_, ()| {
                        output.set(output.get() + 1);
                        Ok(())
                    })
                    .unwrap(),
            )
            .unwrap();
        script.spawn().unwrap();
        let first = script.shutdown();
        let second = script.shutdown();
        assert!(first.clone().now_or_never().is_none());
        assert!(second.clone().now_or_never().is_none());
        assert_eq!(calls.get(), 1);
        assert!(script.state.borrow().phase == Phase::Stopping);
        assert!(click(&mut script, "block-1").is_err());
        script.advance_frame();
        assert!(first.now_or_never().unwrap().is_ok());
        assert!(second.now_or_never().unwrap().is_ok());
        assert!(script.shutdown().now_or_never().unwrap().is_ok());
        assert!(script.state.borrow().phase == Phase::Stopped);
        assert!(script.state.borrow().event_nodes.is_empty());
        assert!(
            script
                .handles
                .pairs::<String, AnyUserData>()
                .next()
                .is_none()
        );
        assert_eq!(calls.get(), 1);
    }

    #[test]
    fn async_cleanup_failure_is_shared_after_the_wait_and_clears_subscriptions() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.subscribe("click", function() end)
            return function()
                engine.next_frame()
                missing_function()
            end
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        let first = script.shutdown();
        let second = script.shutdown();
        assert!(first.clone().now_or_never().is_none());
        script.advance_frame();
        let error = first.now_or_never().unwrap().unwrap_err();
        assert!(error.contains("nil"));
        assert_eq!(second.now_or_never().unwrap().unwrap_err(), error);
        assert_eq!(
            script.shutdown().now_or_never().unwrap().unwrap_err(),
            error
        );
        assert!(script.state.borrow().event_nodes.is_empty());
        assert!(
            script
                .handles
                .pairs::<String, AnyUserData>()
                .next()
                .is_none()
        );
        assert!(script.state.borrow().phase == Phase::Stopped);
    }

    #[test]
    fn bevy_exit_runs_cleanup_before_releasing_the_script() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            local dispose = block.subscribe("click", function() end)
            return function()
                engine.next_frame()
                dispose()
            end
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        let script = Rc::new(RefCell::new(script));
        let mut app = App::new();
        app.add_plugins(bevy::app::TaskPoolPlugin::default())
            .add_message::<bevy::window::WindowCloseRequested>()
            .insert_non_send(script.clone())
            .add_systems(PreUpdate, crate::advance_script_frame)
            .add_systems(Last, crate::shutdown_script);
        let window = app.world_mut().spawn(Window::default()).id();
        app.update();
        assert!(script.borrow().cleanup.is_some());
        app.world_mut()
            .write_message(bevy::window::WindowCloseRequested { window });
        app.update();
        assert!(app.should_exit().is_none());
        assert!(app.world().get_entity(window).is_ok());
        for _ in 0..8 {
            if app.should_exit().is_none() {
                app.update();
            }
        }
        assert!(matches!(
            app.should_exit(),
            Some(bevy::app::AppExit::Success)
        ));
        assert!(app.world().get_entity(window).is_err());
        assert!(script.borrow().state.borrow().phase == Phase::Stopped);
        assert!(!script.borrow().has_click_handler("block-1"));
    }

    #[test]
    fn returned_cleanup_runs_once_with_captured_state_before_vm_teardown() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            local count = 0
            local dispose = block.subscribe("click", function() count += 1 end)
            return function()
                dispose()
                record_cleanup(count)
            end
        end"#
                .into(),
        )
        .unwrap();
        let recorded = Rc::new(Cell::new(None));
        let output = recorded.clone();
        script
            .lua
            .globals()
            .set(
                "record_cleanup",
                script
                    .lua
                    .create_function(move |_, count: u32| {
                        if output.replace(Some(count)).is_some() {
                            return Err(mlua::Error::runtime("종료 함수가 중복 실행됐습니다."));
                        }
                        Ok(())
                    })
                    .unwrap(),
            )
            .unwrap();
        script.spawn().unwrap();
        click(&mut script, "block-1").unwrap();
        click(&mut script, "block-1").unwrap();
        assert_eq!(recorded.get(), None);
        script.shutdown().now_or_never().unwrap().unwrap();
        script.shutdown().now_or_never().unwrap().unwrap();
        assert_eq!(recorded.get(), Some(2));
        assert!(!script.has_click_handler("block-1"));
        assert!(click(&mut script, "block-1").is_err());
        drop(script);
        assert_eq!(recorded.get(), Some(2));
    }

    #[test]
    fn shutdown_clears_subscriptions_even_if_cleanup_exceeds_budget() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.subscribe("click", function() end)
            return function() while true do end end
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(
            script
                .shutdown()
                .now_or_never()
                .unwrap()
                .unwrap_err()
                .contains("실행 예산")
        );
        assert!(script.state.borrow().event_nodes.is_empty());
        assert!(
            script
                .handles
                .pairs::<String, AnyUserData>()
                .next()
                .is_none()
        );
        assert!(script.shutdown().now_or_never().unwrap().is_err());
    }

    #[test]
    fn entry_may_return_nil_but_other_cleanup_types_are_rejected() {
        for value in ["nil", "42"] {
            let mut script = GameScript::new(format!(
                r#"return function()
                engine.spawn_block({{position = {{0, 0, 0}}, color = {{0, 0, 1}}}})
                return {value}
            end"#
            ))
            .unwrap();
            assert_eq!(script.spawn().is_ok(), value == "nil");
            script.shutdown().now_or_never().unwrap().unwrap();
        }
    }

    #[test]
    fn returned_entry_registers_a_closure_on_the_spawned_block() {
        let mut script =
            GameScript::new(std::fs::read_to_string("assets/block.luau").unwrap()).unwrap();
        let blocks = script.spawn().unwrap();
        assert_eq!(blocks[0].position, Vec3::ZERO);
        assert!(script.has_click_handler(&blocks[0].id));
        assert_eq!(
            click(&mut script, "block-1").unwrap(),
            vec![ColorChange {
                target: "block-1".into(),
                color: [1.0, 0.45, 0.18],
            }]
        );
        assert_eq!(
            click(&mut script, "block-1").unwrap()[0].color,
            [0.3, 0.85, 0.55]
        );
        assert!(script.spawn().is_err());
    }

    #[test]
    fn callbacks_retain_captured_block_and_local_state() {
        let mut script = GameScript::new(
            r#"return function()
            local first = engine.spawn_block({position = {-2, 0, 0}, color = {0, 0, 1}})
            local second = engine.spawn_block({position = {2, 0, 0}, color = {1, 0, 0}})
            local count = 0
            second.subscribe("click", function(event)
                count += 1
                if event.kind ~= nil or event.target.id ~= second.id or event.clicks ~= nil then
                    missing_function()
                end
                first.set_color({0, count / 10, 0})
            end)
        end"#
                .into(),
        )
        .unwrap();
        let blocks = script.spawn().unwrap();
        assert!(!script.has_click_handler(&blocks[0].id));
        assert!(script.has_click_handler(&blocks[1].id));
        assert!(click(&mut script, "block-1").unwrap().is_empty());
        assert_eq!(
            click(&mut script, "block-2").unwrap()[0],
            ColorChange {
                target: "block-1".into(),
                color: [0.0, 0.1, 0.0]
            }
        );
        assert_eq!(
            click(&mut script, "block-2").unwrap()[0].color,
            [0.0, 0.2, 0.0]
        );
    }

    #[test]
    fn all_callbacks_run_in_registration_order() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.subscribe("click", function() block.set_color({1, 0, 0}) end)
            block.subscribe("click", function() block.set_color({0, 1, 0}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        let changes = click(&mut script, "block-1").unwrap();
        assert_eq!(changes.len(), 2);
        assert_eq!(changes[0].color, [1.0, 0.0, 0.0]);
        assert_eq!(changes[1].color, [0.0, 1.0, 0.0]);
    }

    #[test]
    fn failed_callback_discards_commands_and_stops_script() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.subscribe("click", function()
                block.set_color({0, 1, 0})
                block.set_color({2, 0, 0})
            end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(click(&mut script, "block-1").unwrap_err().contains("색상"));
        assert!(script.state.borrow().commands.is_empty());
        assert!(
            click(&mut script, "block-1")
                .unwrap_err()
                .contains("실행 중")
        );
    }

    #[test]
    fn rejects_non_function_entry_and_invalid_bindings() {
        assert!(GameScript::new("return {}".into()).is_err());
        for registration in [
            "block.subscribe(\"hover\", function() end)",
            "block.subscribe(\"click\", \"handler\")",
            "block.id = \"forged\"",
        ] {
            let mut script = GameScript::new(format!(
                r#"return function()
                local block = engine.spawn_block({{position = {{0, 0, 0}}, color = {{0, 0, 1}}}})
                {registration}
            end"#
            ))
            .unwrap();
            assert!(script.spawn().is_err());
        }
    }

    #[test]
    fn disposing_one_subscription_is_idempotent_and_keeps_other_listeners() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            local dispose
            dispose = block.subscribe("click", function()
                block.set_color({1, 0, 0})
                dispose()
                dispose()
            end)
            block.subscribe("click", function() block.set_color({0, 1, 0}) end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert_eq!(click(&mut script, "block-1").unwrap().len(), 2);
        assert_eq!(
            click(&mut script, "block-1").unwrap(),
            vec![ColorChange {
                target: "block-1".into(),
                color: [0.0, 1.0, 0.0],
            }]
        );
    }

    #[test]
    fn disposed_callbacks_are_skipped_and_new_callbacks_wait_until_next_event() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            local dispose_next
            local first_click = true
            block.subscribe("click", function()
                block.set_color({1, 0, 0})
                if first_click then
                    first_click = false
                    dispose_next()
                    block.subscribe("click", function() block.set_color({0, 1, 0}) end)
                end
            end)
            dispose_next = block.subscribe("click", function() missing_function() end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert_eq!(click(&mut script, "block-1").unwrap().len(), 1);
        let changes = click(&mut script, "block-1").unwrap();
        assert_eq!(changes.len(), 2);
        assert_eq!(changes[1].color, [0.0, 1.0, 0.0]);
    }

    #[test]
    fn last_dispose_removes_binding_and_bound_setter_works_in_entry() {
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.set_color({1, 0, 0})
            local dispose = block.subscribe("click", function() missing_function() end)
            dispose()
            dispose()
        end"#
                .into(),
        )
        .unwrap();
        assert_eq!(script.spawn().unwrap()[0].color, [1.0, 0.0, 0.0]);
        assert!(!script.has_click_handler("block-1"));
        assert!(click(&mut script, "block-1").unwrap().is_empty());
    }

    #[test]
    fn infinite_loop_is_interrupted_in_entry_and_callback() {
        let mut script = GameScript::new("return function() while true do end end".into()).unwrap();
        assert!(script.spawn().unwrap_err().contains("실행 예산"));
        let mut script = GameScript::new(
            r#"return function()
            local block = engine.spawn_block({position = {0, 0, 0}, color = {0, 0, 1}})
            block.subscribe("click", function() while true do end end)
        end"#
                .into(),
        )
        .unwrap();
        script.spawn().unwrap();
        assert!(
            click(&mut script, "block-1")
                .unwrap_err()
                .contains("실행 예산")
        );
    }
}
