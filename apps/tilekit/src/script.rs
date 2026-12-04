#[path = "script/budget.rs"]
mod budget;
#[path = "script/commands.rs"]
mod commands;
#[path = "script/diagnostics.rs"]
mod diagnostics;
#[path = "script/hud.rs"]
mod hud;
#[cfg(target_arch = "wasm32")]
pub(crate) use hud::present_hud;
#[path = "script/minimap.rs"]
mod minimap;
#[cfg(target_arch = "wasm32")]
pub(crate) use minimap::present as present_minimap;
#[path = "script/lifecycle.rs"]
mod lifecycle;
#[path = "script/modules.rs"]
mod modules;
#[path = "script/save.rs"]
pub(crate) mod save;
#[path = "script/vm.rs"]
mod vm;
pub use commands::{BlockMove, BlockOrder, BlockVisual, ColorChange, NodeChanges, WorldChanges};
use commands::{GameCommand, initial_changes, push_command, world_changes};
#[path = "script/blocks.rs"]
mod blocks;
#[path = "script/components.rs"]
mod components;
#[path = "script/models.rs"]
mod models;
#[path = "script/terrain.rs"]
mod terrain;
pub(crate) use terrain::TerrainMesh;
#[path = "script/nodes.rs"]
mod nodes;
pub(crate) use nodes::DEFAULT_SUN_INTENSITY;
pub use nodes::{MeshMotion, MeshMotionMode, NodeValue, RenderRange, SceneNode};
#[path = "script/sound.rs"]
mod sound;
pub use sound::{SoundPlayback, SoundSettings};
mod events;
#[path = "script/frames.rs"]
mod frames;
#[path = "script/scenes.rs"]
mod scenes;
#[path = "script/screen.rs"]
mod screen;
#[cfg(target_arch = "wasm32")]
pub(crate) use screen::present_screen;
#[path = "script/space.rs"]
mod space;
pub use blocks::{BlockDefinition, BlockPlacement, GridCell};
pub use components::group::{MeshGroup, MeshGroupId};
pub use models::{AnimationSpec, ModelAsset, ModelGeometry};
pub use scenes::{SceneId, SceneSnapshot};
#[cfg(test)]
#[path = "script/tests/blocks.rs"]
mod block_tests;
#[cfg(test)]
#[path = "script/tests/budget.rs"]
mod budget_tests;
pub use events::{ClickInput, ClickQueries, RayHit, SurfaceHit};

use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use bevy::platform::time::Instant;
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

#[cfg(any(target_arch = "wasm32", test))]
use crate::Action;
use crate::input::{Actions, GameInput, devices::Devices};

const MAX_SOURCE_BYTES: usize = 64 * 1024;
const MAX_MEMORY_BYTES: usize = 8 * 1024 * 1024;
const MAX_INTERRUPTS: u32 = 10_000;
const MAX_LAYOUT_INTERRUPTS: u32 = 16_000;
const MAX_START_INTERRUPTS: u32 = 50_000;
const MAX_COMMANDS: usize = 16;
const MAX_HANDLERS: usize = 16;
const MAX_SCENE_ITEMS: usize = 256;
const MAX_MODELS: usize = 128;
const BLOCKED_RECOVERY_TIME: Duration = Duration::from_millis(50);

fn check_recovery_deadline(deadline: Option<Instant>) -> mlua::Result<()> {
    if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
        return Err(mlua::Error::runtime(
            "이동 충돌 복구 시간 한도를 초과했습니다.",
        ));
    }
    Ok(())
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

struct ScriptOwner(Rc<()>);

struct HostState {
    input_actions: Rc<RefCell<Actions>>,
    hud: hud::Hud,
    nodes: nodes::NodeState,
    phase: Phase,
    failure: Option<String>,
    frame_pending: bool,
    tweens_pending: bool,
    physics_pending: bool,
    chunk_work_pending: bool,
    chunk_budget: frames::ChunkBudget,
    frame_stats: frames::Stats,
    preview_chunks: Option<usize>,
    owner: Rc<()>,
    model_count: usize,
    terrain_models: models::TerrainModels,
    next_instance: u64,
    managed: BTreeSet<String>,
    managed_colors: BTreeSet<String>,
    retiring: BTreeSet<String>,
    managed_orders: Vec<BlockOrder>,
    managed_layout: BTreeMap<String, BlockPlacement>,
    component_runs: usize,
    component_signals: usize,
    component_bindings: usize,
    component_effects: usize,
    effect_runs: usize,
    effect_cleanups: usize,
    component_spawns: usize,
    spawn_runs: usize,
    spawn_cleanups: usize,
    component_memos: usize,
    memo_runs: usize,
    memo_reads: usize,
    component_lists: usize,
    list_entries: usize,
    list_keys: String,
    evaluating: usize,
    effect_depth: usize,
    scenes: BTreeSet<SceneId>,
    next_scene: u32,
    unloading_scenes: BTreeSet<SceneId>,
    scene_preparations: scenes::Preparations,
    active_scene: SceneId,
    instances: BTreeMap<String, blocks::BlockInstance>,
    placements: BTreeMap<String, BlockPlacement>,
    occupied: BTreeMap<(SceneId, GridCell), String>,
    fractional: BTreeSet<String>,
    pushes: BTreeMap<String, bevy::math::DVec3>,
    commands: Vec<GameCommand>,
    blocks: BTreeSet<String>,
    parents: BTreeMap<String, String>,
    local_cells: BTreeMap<String, GridCell>,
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
    fn in_pure_read(&self) -> bool {
        self.evaluating > self.effect_depth
    }

    fn plan(&mut self, lua: &Lua, target: &str) -> mlua::Result<Rc<events::DispatchPlan>> {
        if !self.blocks.contains(target) {
            return Err(mlua::Error::runtime("존재하지 않는 블록입니다."));
        }
        if self.placements[target].scene != self.active_scene {
            return Err(mlua::Error::runtime("활성 씬에 속한 블록이 아닙니다."));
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
        fields.add_field_method_get("collidable", |_, block| {
            let state = block.state.borrow();
            let instance = state
                .instances
                .get(&block.id)
                .ok_or_else(|| mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."))?;
            Ok(instance.definition.collidable)
        });
        fields.add_field_method_get("set_collidable", |lua, block| {
            let block = block.clone();
            lua.create_function(move |_, value: mlua::Value| {
                let mlua::Value::Boolean(collidable) = value else {
                    return Err(mlua::Error::runtime("collidable은 boolean이어야 합니다."));
                };
                blocks::set_collidable(&mut block.state.borrow_mut(), &block.id, collidable)
            })
        });
        fields.add_field_method_get("set_color", |lua, block| {
            let block = block.clone();
            lua.create_function(move |_, color: Table| {
                let mut state = block.state.borrow_mut();
                blocks::set_color(&mut state, &block.id, blocks::read_color(color)?)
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
                    subscribe_click(lua, &receiver, &event, handler)
                })?;
            if cache && let Some(node) = block.state.borrow_mut().event_nodes.get_mut(&block.id) {
                node.subscribe_binding = Some(function.clone());
            }
            Ok(function)
        });
    }
}

fn subscribe_click(
    lua: &Lua,
    receiver: &BlockHandle,
    event: &str,
    handler: Function,
) -> mlua::Result<Function> {
    let mut state = receiver.state.borrow_mut();
    blocks::running(&state)?;
    if !state.instances.contains_key(&receiver.id) {
        return Err(mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."));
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
        if state.in_pure_read() {
            return Err(mlua::Error::runtime(
                "순수 계산 중 이벤트 구독을 해제할 수 없습니다.",
            ));
        }
        let phase = state.phase;
        if let Some(group) = state.event_nodes.get_mut(&owner.id)
            && let Some(slot) = group.live.remove(&subscription)
        {
            slot.raw_set(1, mlua::Nil)?;
            if let Some(index) = group.pending.iter().position(|(id, _)| *id == subscription) {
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
}

pub struct GameScript {
    lua: Lua,
    handles: Table,
    dispatch: Function,
    compact: Function,
    components: components::Runtime,
    preview_status: Option<diagnostics::PreviewStatus>,
    actions: Rc<RefCell<Actions>>,
    devices: Rc<RefCell<Devices>>,
    screen: screen::Screen,
    entry: Option<RegistryKey>,
    cleanup: Option<RegistryKey>,
    shutdown: Option<ShutdownFuture>,
    frames: Rc<RefCell<Vec<oneshot::Sender<()>>>>,
    state: Rc<RefCell<HostState>>,
    interrupts: Rc<Cell<u32>>,
    interrupt_limit: Rc<Cell<u32>>,
    recovery_deadline: Rc<Cell<Option<Instant>>>,
}

pub type ScriptHandle = Rc<RefCell<GameScript>>;
pub type ShutdownFuture = Shared<LocalBoxFuture<'static, Result<(), String>>>;

impl GameScript {
    #[cfg(test)]
    pub fn spawn(&mut self) -> Result<Vec<BlockPlacement>, String> {
        Ok(self.start_layout()?.spawns)
    }

    pub fn start_layout(&mut self) -> Result<WorldChanges, String> {
        self.start_layout_with(())
    }

    pub(crate) fn start_layout_with(
        &mut self,
        argument: impl mlua::IntoLuaMulti,
    ) -> Result<WorldChanges, String> {
        let key = self
            .entry
            .take()
            .ok_or("진입 함수는 한 번만 실행할 수 있습니다.")?;
        self.interrupt_limit.set(MAX_START_INTERRUPTS);
        let result = (|| -> mlua::Result<WorldChanges> {
            let entry: Function = self.lua.registry_value(&key)?;
            self.lua.remove_registry_value(key)?;
            self.interrupts.set(0);
            self.state.borrow_mut().phase = Phase::Starting;
            let cleanup = if let Some(preview) = &mut self.preview_status {
                let (cleanup, status, minimap, unsaved): (
                    mlua::Value,
                    mlua::Value,
                    mlua::Value,
                    mlua::Value,
                ) = entry.call(argument)?;
                if let mlua::Value::Function(read) = status {
                    preview.read = Some(read);
                }
                if let mlua::Value::Function(read) = minimap {
                    preview.minimap.read = Some(read);
                }
                if let mlua::Value::Function(read) = unsaved {
                    preview.unsaved = Some(read);
                }
                cleanup
            } else {
                entry.call(argument)?
            };
            let cleanup = match cleanup {
                mlua::Value::Nil => None,
                mlua::Value::Function(function) => Some(function),
                mlua::Value::String(message) => {
                    return Err(mlua::Error::runtime(message.to_str()?.to_owned()));
                }
                _ => {
                    return Err(mlua::Error::runtime(
                        "진입 함수는 종료 콜백을 반환해야 합니다.",
                    ));
                }
            };
            self.components.flush.call::<()>(())?;
            self.sync_screen()?;
            self.cleanup = cleanup
                .map(|function| self.lua.create_registry_value(function))
                .transpose()?;
            let mut state = self.state.borrow_mut();
            initial_changes(state.commands.drain(..))
        })();
        let result = result.and_then(|changes| {
            self.refresh_preview_status();
            // Release initialization garbage before accepting input; entry-local roots are gone here.
            self.lua.gc_collect()?;
            self.state.borrow_mut().phase = Phase::Running;
            Ok(changes)
        });
        self.interrupt_limit.set(MAX_INTERRUPTS);
        self.finish(result)
    }

    pub fn scene_snapshot(&self) -> SceneSnapshot {
        let state = self.state.borrow();
        SceneSnapshot {
            scenes: state.scenes.iter().copied().collect(),
            active: state.active_scene,
        }
    }

    fn begin_update(&self) -> mlua::Result<()> {
        if !self.state.borrow().frame_pending {
            self.interrupts.set(0);
            self.state.borrow_mut().chunk_budget.begin();
            self.components.begin_frame.call::<()>(())?;
            let mut state = self.state.borrow_mut();
            state.frame_pending = true;
            let (memos, effects) = (state.memo_runs, state.effect_runs);
            state.frame_stats.begin(memos, effects);
        }
        Ok(())
    }

    pub(crate) fn tick_tweens(&self, seconds: f64) -> Result<(), String> {
        let state = self.state.borrow();
        let motion_pending = state.tweens_pending || state.physics_pending;
        if state.phase != Phase::Running
            || !(motion_pending || state.chunk_work_pending)
            || !seconds.is_finite()
            || seconds <= 0.
        {
            return Ok(());
        }
        drop(state);
        self.finish(self.begin_update().and_then(|()| {
            if motion_pending {
                self.components.tick_tweens.call(seconds)
            } else {
                Ok(())
            }
        }))
    }

    pub(crate) fn dispatch_animation(
        &self,
        id: impl mlua::IntoLua,
        clip: &str,
        started: bool,
    ) -> Result<(), String> {
        if !self.is_running() {
            return Ok(());
        }
        self.finish((|| {
            let Some(handler) = self
                .components
                .animation_handler
                .call::<Option<Function>>((id, started))?
            else {
                return Ok(());
            };
            self.begin_update()?;
            handler.call(clip)
        })())
    }

    /// Dispatches one input immediately, preserving callback order and lazy event queries.
    /// Reactive work and world commands remain pending until `flush_frame`.
    pub fn dispatch_click(
        &mut self,
        input: ClickInput,
        queries: ClickQueries<'_>,
    ) -> Result<(), String> {
        if self.state.borrow().phase != Phase::Running {
            return Err("스크립트가 실행 중이 아닙니다.".into());
        }
        let result = (|| -> mlua::Result<()> {
            self.begin_update()?;
            if self.update_input_focus()? != 0 {
                return Ok(());
            }
            let path = {
                let mut state = self.state.borrow_mut();
                state.refresh_subscriptions(&self.lua, &self.compact)?;
                state.plan(&self.lua, &input.target)?
            };
            let label = input.screen_position.x;
            events::dispatch(
                &self.lua,
                &self.state,
                &self.handles,
                &self.dispatch,
                input,
                path,
                queries,
            )?;
            self.state.borrow_mut().frame_stats.record(label);
            Ok(())
        })();
        self.finish(result)
    }

    pub fn has_pending_frame(&self) -> bool {
        self.state.borrow().frame_pending
    }

    pub(crate) fn is_running(&self) -> bool {
        self.state.borrow().phase == Phase::Running
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) fn input_error(&self) -> String {
        self.state
            .borrow()
            .failure
            .clone()
            .unwrap_or_else(|| "스크립트가 실행 중이 아닙니다.".into())
    }

    #[cfg(any(target_arch = "wasm32", test))]
    pub(crate) fn queue_action(&mut self, action: Action) {
        if self.is_running() {
            self.actions.borrow_mut().push(GameInput::Action(action));
        }
    }

    #[cfg(test)]
    pub(crate) fn set_movement_key(&mut self, key: KeyCode, pressed: bool) {
        if self.is_running() {
            self.actions.borrow_mut().set_movement_key(key, pressed);
        }
    }

    pub(crate) fn set_input_key(&mut self, code: String, pressed: bool) {
        if self.is_running() {
            self.devices.borrow_mut().key(code, pressed);
        }
    }

    pub(crate) fn input_devices(&self) -> &RefCell<Devices> {
        &self.devices
    }

    pub(crate) fn clear_input(&mut self) {
        self.actions.borrow_mut().clear();
        self.devices.borrow_mut().reset();
    }

    pub(crate) fn dispatch_next_action(&mut self) -> Result<(), String> {
        if !self.is_running() {
            return Ok(());
        }
        if !self.actions.borrow().has_pending() && !self.devices.borrow().has_events() {
            return Ok(());
        }
        let result = (|| {
            self.begin_update()?;
            self.update_input_focus()?;
            let events = self.devices.borrow_mut().take_events();
            for event in events {
                self.components
                    .dispatch_input
                    .call::<()>(event.into_table(&self.lua)?)?;
            }
            let input = self.actions.borrow_mut().next();
            match input {
                #[cfg(any(target_arch = "wasm32", test))]
                Some(GameInput::Action(action)) => {
                    self.components.dispatch_action.call(action.name())
                }
                Some(GameInput::Named(action)) => self.components.dispatch_action.call(action),
                #[cfg(any(target_arch = "wasm32", test))]
                Some(GameInput::Choice { revision, index }) if revision == self.screen.revision => {
                    self.components.dispatch_action.call((mlua::Nil, index))
                }
                #[cfg(any(target_arch = "wasm32", test))]
                Some(GameInput::Choice { .. }) => Ok(()),
                None => Ok(()),
            }
        })();
        self.finish(result)
    }

    pub fn flush_frame(&mut self) -> Result<WorldChanges, String> {
        if !self.state.borrow().frame_pending {
            return Ok(WorldChanges::default());
        }
        let result = (|| -> mlua::Result<WorldChanges> {
            self.components.flush.call::<()>(())?;
            self.sync_screen()?;
            check_recovery_deadline(self.recovery_deadline.get())?;
            let mut state = self.state.borrow_mut();
            state.frame_pending = false;
            state.chunk_budget.complete(self.interrupts.get());
            let (memos, effects) = (state.memo_runs, state.effect_runs);
            state.frame_stats.complete(memos, effects);
            Ok(world_changes(state.commands.drain(..)))
        })();
        self.recovery_deadline.set(None);
        if result.is_ok() {
            self.refresh_preview_status();
        }
        self.interrupt_limit.set(MAX_INTERRUPTS);
        self.finish(result)
    }

    /// Runs a complete single-input frame for headless callers and existing event benchmarks.
    #[allow(dead_code)]
    pub fn click(
        &mut self,
        input: ClickInput,
        queries: ClickQueries<'_>,
    ) -> Result<WorldChanges, String> {
        self.dispatch_click(input, queries)?;
        self.flush_frame()
    }

    pub fn has_click_handler(&self, target: &str) -> bool {
        let mut state = self.state.borrow_mut();
        if state.phase != Phase::Running
            || state.active_handlers == 0
            || !state.blocks.contains(target)
            || state.placements[target].scene != state.active_scene
        {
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

    #[cfg(test)]
    pub fn block_orders(&self) -> Vec<BlockOrder> {
        self.state.borrow().managed_orders.clone()
    }

    fn finish<T>(&self, result: mlua::Result<T>) -> Result<T, String> {
        result.map_err(|error| {
            // Captured Lua values cannot be rolled back. Stop this script after an error.
            let mut state = self.state.borrow_mut();
            state.frame_pending = false;
            state.frame_stats.cancel();
            state.commands.clear();
            state.dispatch_plan = None;
            state.handler_query = None;
            state.dirty_nodes.clear();
            state.event_nodes.clear();
            state.active_handlers = 0;
            state.phase = Phase::Failed;
            state
                .failure
                .get_or_insert_with(|| error.to_string())
                .clone()
        })
    }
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

#[cfg(test)]
#[path = "script/tests.rs"]
mod tests;
