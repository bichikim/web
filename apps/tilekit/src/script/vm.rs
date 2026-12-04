use super::*;

impl GameScript {
    pub fn new(source: String) -> Result<Self, String> {
        Self::with_name(source, "assets/block.luau")
    }

    pub(crate) fn with_name(source: String, name: &str) -> Result<Self, String> {
        if source.len() > MAX_SOURCE_BYTES {
            return Err("스크립트 크기는 64 KiB 이하여야 합니다.".into());
        }
        Self::load(&source, name).map_err(|error| error.to_string())
    }

    fn load(source: &str, name: &str) -> mlua::Result<Self> {
        // The declaration runtime sorts changed branches before the public globals are cleared.
        let lua = Lua::new_with(StdLib::TABLE, LuaOptions::default())?;
        lua.set_memory_limit(MAX_MEMORY_BYTES)?;
        // Luau table.freeze rejects protected metatables; retain the existing host-side freeze contract.
        let attach = lua.create_function(|_, (event, metatable): (Table, Table)| {
            event.set_metatable(Some(metatable))?;
            event.set_readonly(true);
            Ok(event)
        })?;
        let bootstrap: Function = lua
            .load(include_str!("dispatch.luau"))
            .set_name("tilekit/dispatch.luau")
            .set_mode(ChunkMode::Text)
            .eval()?;
        let dispatch = bootstrap.call(attach)?;
        let compact = lua
            .load(include_str!("compact.luau"))
            .set_name("tilekit/compact.luau")
            .set_mode(ChunkMode::Text)
            .eval()?;
        let interrupts = Rc::new(Cell::new(0));
        let interrupt_count = interrupts.clone();
        let interrupt_limit = Rc::new(Cell::new(MAX_INTERRUPTS));
        let limit = interrupt_limit.clone();
        let recovery_deadline = Rc::new(Cell::new(None));
        let interrupt_deadline = recovery_deadline.clone();
        lua.set_interrupt(move |_| {
            let count = interrupt_count.get() + 1;
            interrupt_count.set(count);
            if count > limit.get() {
                return Err(mlua::Error::runtime("스크립트 실행 예산을 초과했습니다."));
            }
            if count.is_multiple_of(64) {
                check_recovery_deadline(interrupt_deadline.get())?;
            }
            Ok(VmState::Continue)
        });
        let empty_subscriptions = lua.create_table()?;
        empty_subscriptions.set_readonly(true);
        let state = Rc::new(RefCell::new(HostState {
            nodes: nodes::NodeState::default(),
            phase: Phase::Loading,
            failure: None,
            frame_pending: false,
            tweens_pending: false,
            physics_pending: false,
            chunk_work_pending: false,
            chunk_budget: frames::ChunkBudget::default(),
            frame_stats: frames::Stats::default(),
            owner: Rc::new(()),
            model_count: 0,
            terrain_models: models::TerrainModels::default(),
            next_instance: 1,
            managed: BTreeSet::new(),
            managed_colors: BTreeSet::new(),
            retiring: BTreeSet::new(),
            managed_orders: Vec::new(),
            managed_layout: BTreeMap::new(),
            component_runs: 0,
            component_signals: 0,
            component_bindings: 0,
            component_effects: 0,
            effect_runs: 0,
            effect_cleanups: 0,
            component_spawns: 0,
            spawn_runs: 0,
            spawn_cleanups: 0,
            component_memos: 0,
            memo_runs: 0,
            memo_reads: 0,
            component_lists: 0,
            list_entries: 0,
            list_keys: String::new(),
            evaluating: 0,
            effect_depth: 0,
            scenes: BTreeSet::from([SceneId::DEFAULT]),
            active_scene: SceneId::DEFAULT,
            instances: BTreeMap::new(),
            placements: BTreeMap::new(),
            occupied: BTreeMap::new(),
            pushes: BTreeMap::new(),
            fractional: BTreeSet::new(),
            commands: Vec::new(),
            blocks: BTreeSet::new(),
            parents: BTreeMap::new(),
            local_cells: BTreeMap::new(),
            event_nodes: BTreeMap::new(),
            active_handlers: 0,
            dirty_nodes: Vec::with_capacity(MAX_COMMANDS),
            empty_subscriptions,
            dispatch_plan: None,
            handler_query: None,
            routes_dirty: false,
            next_subscription: 1,
        }));
        lua.set_app_data(ScriptOwner(state.borrow().owner.clone()));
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
        models::install(&lua, &engine, &state)?;
        blocks::install(&lua, &engine, &state, &handles)?;
        scenes::install(&lua, &engine, &state, &handles)?;
        sound::install(&lua, &engine, &state)?;
        let components = components::install(
            &lua,
            &engine,
            &state,
            &handles,
            &recovery_deadline,
            &interrupt_limit,
            &interrupts,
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
            .set_name(name)
            .set_mode(ChunkMode::Text)
            .eval()?;
        let entry = Some(lua.create_registry_value(entry)?);
        Ok(Self {
            lua,
            handles,
            dispatch,
            compact,
            components,
            preview_status: None,
            actions: Actions::default(),
            screen: screen::Screen::default(),
            entry,
            cleanup: None,
            shutdown: None,
            frames,
            state,
            interrupts,
            interrupt_limit,
            recovery_deadline,
        })
    }
}
