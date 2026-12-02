use super::*;

const MAX_SCENES: usize = 16;

#[derive(Default)]
pub(super) struct Preparations {
    next: u32,
    requests: BTreeMap<u32, Preparation>,
}

struct Preparation {
    scene: SceneId,
    result: Option<Result<(), String>>,
}

impl GameScript {
    pub(crate) fn pending_scenes(&self) -> Vec<SceneId> {
        self.state
            .borrow()
            .scene_preparations
            .requests
            .values()
            .filter(|request| request.result.is_none())
            .map(|request| request.scene)
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect()
    }

    pub(crate) fn scene_prepared(
        &self,
        scene: SceneId,
        result: Result<(), String>,
    ) -> Result<(), String> {
        if !self.is_running() {
            return Ok(());
        }
        let update = self.begin_update();
        self.finish(update)?;
        for preparation in self
            .state
            .borrow_mut()
            .scene_preparations
            .requests
            .values_mut()
        {
            if preparation.scene == scene && preparation.result.is_none() {
                preparation.result = Some(result.clone());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub struct SceneId(u32);

impl SceneId {
    pub const DEFAULT: Self = Self(0);
}

#[derive(Clone, Debug, PartialEq)]
pub struct SceneSnapshot {
    pub scenes: Vec<SceneId>,
    pub active: SceneId,
}

#[derive(Clone)]
pub(super) struct SceneHandle {
    pub(super) id: SceneId,
    pub(super) state: Rc<RefCell<HostState>>,
    pub(super) handles: Table,
}

impl SceneHandle {
    pub(super) fn validate_available(&self, lua: &Lua, state: &HostState) -> mlua::Result<()> {
        self.validate(lua, state)?;
        if state.unloading_scenes.contains(&self.id) {
            return Err(mlua::Error::runtime("언로드 중인 씬입니다."));
        }
        Ok(())
    }

    fn validate(&self, lua: &Lua, state: &HostState) -> mlua::Result<()> {
        if lua
            .app_data_ref::<ScriptOwner>()
            .is_none_or(|owner| !Rc::ptr_eq(&owner.0, &state.owner))
        {
            return Err(mlua::Error::runtime("다른 엔진의 씬입니다."));
        }
        if !state.scenes.contains(&self.id) {
            return Err(mlua::Error::runtime("존재하지 않는 씬입니다."));
        }
        Ok(())
    }

    pub(super) fn blocker_at(&self, lua: &Lua, cell: Table) -> mlua::Result<Option<AnyUserData>> {
        let cell = blocks::cell(cell)?;
        let state = self.state.borrow();
        self.validate(lua, &state)?;
        space::blocker_at(&state, self.id, cell)
            .map(|id| self.handles.raw_get(id))
            .transpose()
    }

    fn blocks_in_box(&self, lua: &Lua, min: Table, max: Table) -> mlua::Result<Table> {
        let min = blocks::cell(min)?;
        let max = blocks::cell(max)?;
        if min.x > max.x || min.y > max.y || min.z > max.z {
            return Err(mlua::Error::runtime(
                "조회 범위의 각 축에서 최소 칸은 최대 칸 이하여야 합니다.",
            ));
        }
        let state = self.state.borrow();
        self.validate(lua, &state)?;
        let hits = lua.create_table()?;
        for (index, placement) in space::blocks_in_box(&state, self.id, min, max).enumerate() {
            let cell = placement.world_cell;
            let position = placement.world_position;
            let cell = lua.create_table_from([("x", cell.x), ("y", cell.y), ("z", cell.z)])?;
            let position =
                lua.create_table_from([("x", position.x), ("y", position.y), ("z", position.z)])?;
            cell.set_readonly(true);
            position.set_readonly(true);
            let hit = lua.create_table()?;
            hit.raw_set(
                "block",
                self.handles.raw_get::<AnyUserData>(placement.id.as_str())?,
            )?;
            hit.raw_set("cell", cell)?;
            hit.raw_set("position", position)?;
            hit.set_readonly(true);
            hits.raw_seti(index + 1, hit)?;
        }
        hits.set_readonly(true);
        Ok(hits)
    }

    fn despawn(&self, lua: &Lua, value: AnyUserData) -> mlua::Result<()> {
        let block = value.borrow::<BlockHandle>()?;
        let mut state = self.state.borrow_mut();
        self.validate(lua, &state)?;
        blocks::running(&state)?;
        if !Rc::ptr_eq(&block.state, &self.state) {
            return Err(mlua::Error::runtime("다른 엔진의 블록 인스턴스입니다."));
        }
        if state.managed.contains(&block.id) {
            return Err(mlua::Error::runtime(
                "선언형 블록은 자식 목록 또는 unmount로 관리하세요.",
            ));
        }
        if !state.instances.contains_key(&block.id) {
            return Err(mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."));
        }
        let Some(placement) = state.placements.get(&block.id) else {
            return Ok(());
        };
        if placement.scene != self.id {
            return Err(mlua::Error::runtime("이 씬에 배치된 블록이 아닙니다."));
        }
        let ids = blocks::subtree(&state, &block.id);
        push_command(&mut state.commands, GameCommand::Despawn(ids.clone()))?;
        state.occupied.retain(|_, owner| !ids.contains(owner));
        for id in &ids {
            state.blocks.remove(id);
            state.placements.remove(id);
        }
        // Keep descendant relationships for respawn; detach this subtree from its former parent.
        state.parents.remove(&block.id);
        state.dispatch_plan = None;
        state.handler_query = None;
        Ok(())
    }

    fn spawn(&self, lua: &Lua, value: AnyUserData, options: Table) -> mlua::Result<()> {
        let block = value.borrow::<BlockHandle>()?;
        let mut state = self.state.borrow_mut();
        self.validate_available(lua, &state)?;
        blocks::running(&state)?;
        if !Rc::ptr_eq(&block.state, &self.state) {
            return Err(mlua::Error::runtime("다른 엔진의 블록 인스턴스입니다."));
        }
        if state.managed.contains(&block.id) {
            return Err(mlua::Error::runtime("선언형 블록은 mount에서 배치합니다."));
        }
        if state.blocks.contains(&block.id) {
            return Err(mlua::Error::runtime("이미 스폰된 블록 인스턴스입니다."));
        }
        let definition = state
            .instances
            .get(&block.id)
            .ok_or_else(|| mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."))?
            .definition
            .clone();
        let request =
            blocks::prepare_placement(&state, &self.state, &definition, self.id, &options)?;
        blocks::spawn_instance(&mut state, &block.id, request)
    }
}

impl UserData for SceneHandle {
    fn add_methods<M: UserDataMethods<Self>>(methods: &mut M) {
        methods.add_meta_method(mlua::MetaMethod::Eq, |_, scene, other: AnyUserData| {
            Ok(other
                .borrow::<SceneHandle>()
                .is_ok_and(|other| scene.id == other.id && Rc::ptr_eq(&scene.state, &other.state)))
        });
    }

    fn add_fields<F: UserDataFields<Self>>(fields: &mut F) {
        fields.add_field_method_get("is_active", |_, scene| {
            let state = scene.state.borrow();
            Ok(state.scenes.contains(&scene.id) && state.active_scene == scene.id)
        });
        fields.add_field_method_get("block_at", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, cell: Table| {
                let cell = blocks::cell(cell)?;
                let state = scene.state.borrow();
                scene.validate(lua, &state)?;
                let id = state
                    .occupied
                    .get(&(scene.id, cell))
                    .map(String::as_str)
                    .or_else(|| {
                        space::noncollidable_aligned(&state, scene.id)
                            .find(|block| {
                                block.definition.occupied_cells.iter().any(|offset| {
                                    block.world_cell.translated(*offset).ok() == Some(cell)
                                })
                            })
                            .map(|block| block.id.as_str())
                    });
                id.map(|id| scene.handles.raw_get::<AnyUserData>(id))
                    .transpose()
            })
        });
        fields.add_field_method_get("blocks_in_box", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, (min, max): (Table, Table)| {
                scene.blocks_in_box(lua, min, max)
            })
        });
        fields.add_field_method_get("can_stand", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, cell: Table| {
                let cell = blocks::cell(cell)?;
                let floor = GridCell {
                    y: cell.y - 1,
                    ..cell
                };
                let state = scene.state.borrow();
                scene.validate(lua, &state)?;
                Ok(space::blocker_at(&state, scene.id, cell).is_none()
                    && (state.occupied.contains_key(&(scene.id, floor))
                        || space::fractional_supports(&state, scene.id, cell)))
            })
        });
        fields.add_field_method_get("spawn", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, (block, options): (AnyUserData, Table)| {
                scene.spawn(lua, block, options)
            })
        });
        fields.add_field_method_get("despawn", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, block: AnyUserData| scene.despawn(lua, block))
        });
        fields.add_field_method_get("activate", |lua, scene| {
            let scene = scene.clone();
            lua.create_function(move |lua, ()| {
                let mut state = scene.state.borrow_mut();
                scene.validate(lua, &state)?;
                blocks::running(&state)?;
                if state.unloading_scenes.contains(&scene.id) {
                    return Err(mlua::Error::runtime(
                        "언로드 중인 씬을 활성화할 수 없습니다.",
                    ));
                }
                if state.active_scene != scene.id {
                    push_command(&mut state.commands, GameCommand::ActivateScene(scene.id))?;
                    state.active_scene = scene.id;
                    state.dispatch_plan = None;
                    state.handler_query = None;
                }
                Ok(())
            })
        });
    }
}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
    handles: &Table,
) -> mlua::Result<()> {
    engine.set(
        "default_scene",
        lua.create_userdata(SceneHandle {
            id: SceneId::DEFAULT,
            state: state.clone(),
            handles: handles.clone(),
        })?,
    )?;
    let state = state.clone();
    let handles = handles.clone();
    engine.set(
        "create_scene",
        lua.create_function(move |lua, ()| {
            let mut host = state.borrow_mut();
            blocks::running(&host)?;
            if host.scenes.len() >= MAX_SCENES {
                return Err(mlua::Error::runtime(
                    "씬은 기본 씬을 포함해 16개까지 만들 수 있습니다.",
                ));
            }
            let id = SceneId(host.next_scene);
            let next = host
                .next_scene
                .checked_add(1)
                .ok_or_else(|| mlua::Error::runtime("씬 ID 한도를 초과했습니다."))?;
            let handle = lua.create_userdata(SceneHandle {
                id,
                state: state.clone(),
                handles: handles.clone(),
            })?;
            push_command(&mut host.commands, GameCommand::CreateScene(id))?;
            host.next_scene = next;
            host.scenes.insert(id);
            Ok(handle)
        })?,
    )?;
    Ok(())
}

fn check_unload(lua: &Lua, scene: &SceneHandle, state: &HostState) -> mlua::Result<()> {
    scene.validate(lua, state)?;
    blocks::running(state)?;
    if scene.id == SceneId::DEFAULT || scene.id == state.active_scene {
        return Err(mlua::Error::runtime(
            "기본 씬과 활성 씬은 언로드할 수 없습니다.",
        ));
    }
    if state
        .placements
        .values()
        .any(|block| block.scene == scene.id && !state.managed.contains(&block.id))
    {
        return Err(mlua::Error::runtime(
            "직접 배치한 블록은 씬 언로드 전에 despawn 하세요.",
        ));
    }
    Ok(())
}

pub(super) fn install_host(
    lua: &Lua,
    host: &Table,
    state: &Rc<RefCell<HostState>>,
) -> mlua::Result<()> {
    let requests = state.clone();
    host.set(
        "request_scene",
        lua.create_function(move |lua, value: AnyUserData| {
            let scene = value.borrow::<SceneHandle>()?;
            let mut state = requests.borrow_mut();
            scene.validate_available(lua, &state)?;
            blocks::running(&state)?;
            let pending = &mut state.scene_preparations;
            if pending.requests.len() >= MAX_SCENES {
                return Err(mlua::Error::runtime(
                    "동시에 16개까지 씬 준비를 요청할 수 있습니다.",
                ));
            }
            pending.next = pending
                .next
                .checked_add(1)
                .ok_or_else(|| mlua::Error::runtime("씬 준비 요청 ID 한도를 초과했습니다."))?;
            let id = pending.next;
            pending.requests.insert(
                id,
                Preparation {
                    scene: scene.id,
                    result: None,
                },
            );
            Ok(id)
        })?,
    )?;
    let requests = state.clone();
    host.set(
        "cancel_scene",
        lua.create_function(move |_, id: u32| {
            requests
                .borrow_mut()
                .scene_preparations
                .requests
                .remove(&id);
            Ok(())
        })?,
    )?;
    let requests = state.clone();
    host.set(
        "take_scene",
        lua.create_function(move |_, id: u32| {
            let mut state = requests.borrow_mut();
            let requests = &mut state.scene_preparations.requests;
            if let Some(result) = requests
                .get_mut(&id)
                .and_then(|request| request.result.take())
            {
                requests.remove(&id);
                Ok((true, result.err()))
            } else {
                Ok((false, None))
            }
        })?,
    )?;
    let scenes = state.clone();
    host.set(
        "check_unload_scene",
        lua.create_function(move |lua, value: AnyUserData| {
            let scene = value.borrow::<SceneHandle>()?;
            let mut state = scenes.borrow_mut();
            check_unload(lua, &scene, &state)?;
            Ok(state.unloading_scenes.insert(scene.id))
        })?,
    )?;
    let scenes = state.clone();
    host.set(
        "unload_scene",
        lua.create_function(move |lua, value: AnyUserData| {
            let scene = value.borrow::<SceneHandle>()?;
            let mut state = scenes.borrow_mut();
            check_unload(lua, &scene, &state)?;
            if state
                .placements
                .values()
                .any(|block| block.scene == scene.id)
            {
                return Err(mlua::Error::runtime(
                    "씬의 배치 정리가 완료되지 않았습니다.",
                ));
            }
            push_command(&mut state.commands, GameCommand::RemoveScene(scene.id))?;
            state.scenes.remove(&scene.id);
            state.unloading_scenes.remove(&scene.id);
            for request in state.scene_preparations.requests.values_mut() {
                if request.scene == scene.id {
                    request.result = Some(Err("씬이 언로드되었습니다.".into()));
                }
            }
            Ok(())
        })?,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prepares_and_unloads_a_scene_and_releases_its_owned_resources() {
        let mut script = GameScript::new(
            r#"return function()
                local field, arena = engine.default_scene, engine.create_scene()
                local cleaned, exits = 0, 0
                local Part = engine.component(function()
                    engine.on_cleanup(function() cleaned += exits end)
                    return {
                        engine.SceneEvents({on_exit=function() exits += 1 end}),
                        engine.Block({occupied_cells={{x=0,y=0,z=0}}, on_click=function() end}),
                    }
                end)
                engine.mount(Part(), {scene=arena})
                local cancel = engine.prepare_scene({scene=arena,on_ready=function() canceled_ran() end})
                cancel()
                engine.prepare_scene({scene=arena,on_ready=function(event) event.scene.activate() end})
                engine.on_action(function()
                    field.activate()
                    engine.unload_scene(arena)
                    engine.unload_scene(arena)
                end)
                return nil,function() return "" .. cleaned end
            end"#
            .into(),
        )
        .unwrap();
        script.enable_frame_metrics();
        script.start_layout().unwrap();
        let scene = script.pending_scenes()[0];
        assert_eq!(script.scene_snapshot().active, SceneId::DEFAULT);
        script.scene_prepared(scene, Ok(())).unwrap();
        assert_eq!(script.flush_frame().unwrap().active_scene, Some(scene));
        assert!(script.pending_scenes().is_empty());
        script.queue_action(crate::Action::Cancel);
        script.dispatch_next_action().unwrap();
        let changes = script.flush_frame().unwrap();
        assert_eq!(changes.removed_scenes, [scene]);
        assert_eq!(changes.despawns.len(), 1);
        assert_eq!(script.scene_snapshot().scenes, [SceneId::DEFAULT]);
        assert_eq!(script.state.borrow().active_handlers, 0);
        assert_eq!(script.example_preview(), "1");
    }

    #[test]
    fn block_at_preserves_handle_identity_and_uses_only_the_receivers_occupancy() {
        GameScript::new(
            r#"return function()
                local first, second = engine.default_scene, engine.create_scene()
                local cell = {x=0, y=0, z=0}
                local adjacent = {x=1, y=0, z=0}
                local model = engine.create_box_model({size={x=1, y=1, z=1}, color={r=1, g=1, b=1}})
                local block = engine.create_block({model=model, occupied_cells={cell, adjacent}})
                first.spawn(block, {cell=cell})
                if first.block_at(adjacent) ~= block or second.block_at(adjacent) ~= nil then wrong_block() end
                first.despawn(block)
                if first.block_at(adjacent) ~= nil then still_placed() end
                second.spawn(block, {cell=cell})
                if second.block_at(adjacent) ~= block then missing_inactive_block() end
            end"#
                .into(),
        )
        .unwrap()
        .spawn()
        .unwrap();
    }

    #[test]
    fn box_queries_use_occupied_cells_deduplicate_blocks_and_respect_the_scene() {
        GameScript::new(
            r#"return function()
                local scene, other = engine.default_scene, engine.create_scene()
                local function cell(x, y, z) return {x=x, y=y, z=z} end
                local origin = cell(0,0,0)
                local model = engine.create_box_model({size=cell(1,1,1),color={r=1,g=1,b=1}})
                local function place(in_scene, position, cells)
                    local block = engine.create_block({model=model,occupied_cells=cells or {origin}})
                    in_scene.spawn(block, {cell=position})
                    return block
                end
                local first = place(scene,origin,{origin,cell(1,0,0),cell(2,0,0)})
                place(scene,cell(2,1,0))
                place(scene,cell(3,0,1))
                local last = place(scene,cell(4,0,0))
                local foreign = place(other,cell(1,0,0))
                local min,max = cell(1,0,0),cell(4,0,0)
                local hits = scene.blocks_in_box(min,max)
                if #hits ~= 2 or hits[1].block ~= first or hits[2].block ~= last
                    or hits[1].cell.x ~= 0 or hits[2].position.x ~= 4 then wrong_hits() end
                local inactive = other.blocks_in_box(min,max)
                if #inactive ~= 1 or inactive[1].block ~= foreign then wrong_scene() end
                scene.despawn(first)
                local remaining = scene.blocks_in_box(min,max)
                if #remaining ~= 1 or remaining[1].block ~= last then stale_hit() end
                local all = scene.blocks_in_box(cell(-1000000,-1000000,-1000000),cell(1000000,1000000,1000000))
                if #all ~= 3 or #hits ~= 2 or hits[1].block ~= first then invalid_snapshot() end
            end"#
                .into(),
        )
        .unwrap()
        .spawn()
        .unwrap();
    }

    #[test]
    fn box_queries_reject_a_reversed_axis() {
        let mut script = GameScript::new(
            r#"return function()
                engine.default_scene.blocks_in_box({x=0,y=2,z=0},{x=1,y=1,z=0})
            end"#
                .into(),
        )
        .unwrap();
        assert!(script.spawn().unwrap_err().contains("조회 범위"));
    }

    #[test]
    fn box_query_results_and_position_records_are_read_only() {
        for mutation in [
            "hits[1] = nil",
            "hits[1].block = nil",
            "hits[1].position.x = 1",
            "hits[1].cell.x = 1",
        ] {
            let mut script = GameScript::new(format!(
                r#"return function()
                    local scene = engine.default_scene
                    local origin = {{x=0,y=0,z=0}}
                    local model = engine.create_box_model({{size={{x=1,y=1,z=1}},color={{r=1,g=1,b=1}}}})
                    scene.spawn(engine.create_block({{model=model,occupied_cells={{origin}}}}), {{cell=origin}})
                    local hits = scene.blocks_in_box(origin,origin)
                    {mutation}
                end"#
            ))
            .unwrap();
            let error = script.spawn().unwrap_err();
            assert!(error.contains("readonly"), "{error}");
        }
    }

    #[test]
    fn scene_handles_reject_another_engine_even_when_recreated_in_the_current_vm() {
        let first = GameScript::new("return function() end".into()).unwrap();
        let mut second =
            GameScript::new("return function() foreign.activate() end".into()).unwrap();
        let handle = second
            .lua
            .create_userdata(SceneHandle {
                id: SceneId::DEFAULT,
                state: first.state.clone(),
                handles: first.handles.clone(),
            })
            .unwrap();
        second.lua.globals().set("foreign", handle).unwrap();
        assert!(second.spawn().unwrap_err().contains("다른 엔진"));
    }
}
