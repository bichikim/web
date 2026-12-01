use super::*;
use bevy::math::DVec3;

const OCCUPIED_CELL: &str = "이미 점유된 격자 셀입니다.";

pub(super) enum Layout {
    Applied(Table),
    Blocked(Table),
}

fn blocked_layout(
    lua: &Lua,
    state: &HostState,
    handles: &Table,
    first_id: &str,
    first: Option<&BlockPlacement>,
    second: &BlockPlacement,
    hit: GridCell,
) -> mlua::Result<Layout> {
    let mut events = Vec::new();
    if state.phase == Phase::Running {
        let candidates = [(first, second.id.as_str()), (Some(second), first_id)];
        for (candidate, blocker) in candidates {
            let Some(candidate) = candidate else { continue };
            let Some(previous) = state.placements.get(&candidate.id) else {
                continue;
            };
            if previous.world_position == candidate.world_position
                && previous.definition.collidable == candidate.definition.collidable
            {
                continue;
            }
            let event = lua.create_table_from([
                ("target", handles.raw_get::<AnyUserData>(&*candidate.id)?),
                ("blocker", handles.raw_get::<AnyUserData>(blocker)?),
            ])?;
            for (key, cell) in [
                ("from_cell", previous.world_cell),
                ("to_cell", candidate.world_cell),
                ("hit_cell", hit),
            ] {
                let record =
                    lua.create_table_from([("x", cell.x), ("y", cell.y), ("z", cell.z)])?;
                record.set_readonly(true);
                event.raw_set(key, record)?;
            }
            for (key, position) in [
                ("from_position", previous.world_position),
                ("to_position", candidate.world_position),
            ] {
                let record = lua.create_table_from([
                    ("x", position.x),
                    ("y", position.y),
                    ("z", position.z),
                ])?;
                record.set_readonly(true);
                event.raw_set(key, record)?;
            }
            events.push(event);
        }
    }
    if events.is_empty() {
        return Err(mlua::Error::runtime(OCCUPIED_CELL));
    }
    Ok(Layout::Blocked(lua.create_sequence_from(events)?))
}

fn fractional_collision<'a>(
    placements: &'a BTreeMap<String, BlockPlacement>,
    fractional: &BTreeSet<String>,
    occupied: &'a BTreeMap<(SceneId, GridCell), String>,
) -> Option<(&'a String, &'a BlockPlacement, GridCell)> {
    for id in fractional {
        let target = &placements[id];
        for volume in space::collidable_volumes(target) {
            for cell in volume.cells(false) {
                if let Some(other) = occupied.get(&(target.scene, cell))
                    && volume.overlaps(space::cell_volume(cell))
                {
                    return Some((other, target, cell));
                }
            }
            for other in fractional
                .range::<String, _>(..id)
                .map(|id| &placements[id])
            {
                if other.scene == target.scene {
                    for candidate in space::collidable_volumes(other) {
                        if volume.overlaps(candidate) {
                            let hit = GridCell::containing(volume.min.max(candidate.min)).ok()?;
                            return Some((&other.id, target, hit));
                        }
                    }
                }
            }
        }
    }
    None
}

struct Candidate {
    block: BlockPlacement,
    is_placed: bool,
    cell: GridCell,
    declared_position: DVec3,
}

fn read_placement(
    state: &HostState,
    item: &Table,
    parent_placement: impl Fn(&str) -> Option<(SceneId, DVec3, bool)>,
) -> mlua::Result<Candidate> {
    let handle: AnyUserData = item.raw_get("block")?;
    let block = handle.borrow::<BlockHandle>()?;
    if !state.managed.contains(&block.id) || state.retiring.contains(&block.id) {
        return Err(mlua::Error::runtime("유효하지 않은 선언형 블록입니다."));
    }
    let scene: AnyUserData = item.raw_get("scene")?;
    let scene = scene.borrow::<scenes::SceneHandle>()?;
    if !Rc::ptr_eq(&scene.state, &block.state) {
        return Err(mlua::Error::runtime("다른 엔진의 씬입니다."));
    }
    let local: Table = item.raw_get("cell")?;
    let (cell, position) = if item.raw_get::<bool>("continuous")? {
        let position = blocks::position(&local)?;
        (GridCell::containing(position)?, position)
    } else {
        let cell = blocks::cell(local)?;
        (cell, cell.position().as_dvec3())
    };
    let parent: Option<AnyUserData> = item.raw_get("parent")?;
    let parent = parent
        .map(|parent| parent.borrow::<BlockHandle>().map(|value| value.id.clone()))
        .transpose()?;
    let parent_data = parent
        .as_deref()
        .map(|id| {
            parent_placement(id)
                .ok_or_else(|| mlua::Error::runtime("선언형 부모 배치 순서가 유효하지 않습니다."))
        })
        .transpose()?;
    let requested_placement = match item.raw_get::<mlua::Value>("placed")? {
        mlua::Value::Boolean(value) => value,
        _ => return Err(mlua::Error::runtime("placed는 boolean이어야 합니다.")),
    };
    let frame = group::for_item(item)?;
    let is_placed = requested_placement
        && frame.as_ref().is_none_or(|frame| frame.placed)
        && parent_data.is_none_or(|(_, _, placed)| placed);
    let instance = &state.instances[&block.id];
    let definition: AnyUserData = item.raw_get("definition")?;
    let definition = definition.borrow::<Definition>()?;
    if !Rc::ptr_eq(&definition.owner, &state.owner) {
        return Err(mlua::Error::runtime("다른 엔진의 모델 정의입니다."));
    }
    let definition = definition.value.clone();
    let translated = frame
        .as_ref()
        .map_or(Ok(cell), |frame| frame.block_cell(cell))?;
    let declared_position = position;
    // Keep a forced displacement until the script supplies a different local position.
    let push_offset = if declared_position == instance.declared_position {
        instance.push_offset
    } else {
        DVec3::ZERO
    };
    let position = position + (translated.position() - cell.position()).as_dvec3() + push_offset;
    let world_position = if let Some((parent_scene, parent_position, _)) = parent_data {
        if parent_scene != scene.id {
            return Err(mlua::Error::runtime("부모 블록은 같은 씬에 있어야 합니다."));
        }
        parent_position + position
    } else {
        position
    };
    let world_cell = GridCell::containing(world_position)?;
    let model_id =
        |definition: &blocks::BlockDefinition| definition.model.as_ref().map(|model| model.id);
    let default_color = if model_id(&instance.definition) != model_id(&definition) {
        definition.default_color()
    } else {
        instance.color
    };
    let color = item
        .raw_get::<Option<Table>>("color")?
        .map(blocks::read_color)
        .transpose()?
        .unwrap_or(default_color);
    let placement = BlockPlacement {
        id: block.id.clone(),
        scene: scene.id,
        parent,
        position: position.as_vec3(),
        world_cell,
        world_position,
        color,
        definition,
    };
    Ok(Candidate {
        block: placement,
        is_placed,
        cell: translated,
        declared_position,
    })
}

fn record_changes(changes: &mut WorldChanges, old: &BlockPlacement, block: &BlockPlacement) {
    let id = &block.id;
    if old.position != block.position || old.world_position != block.world_position {
        changes.moves.push(block.movement());
    }
    if !Arc::ptr_eq(&old.definition, &block.definition)
        && !old.definition.same_visuals(&block.definition)
    {
        changes.models.push(BlockVisual {
            target: id.clone(),
            definition: block.definition.clone(),
            occupied_cells_changed: old.definition.occupied_cells
                != block.definition.occupied_cells,
        });
    }
    if old.color != block.color {
        changes.colors.push(ColorChange {
            target: id.clone(),
            color: block.color,
        });
    }
}

fn store_placement(
    state: &mut HostState,
    block: BlockPlacement,
    cell: GridCell,
    declared_position: DVec3,
    is_placed: bool,
) {
    let id = &block.id;
    let instance = state.instances.get_mut(id).unwrap();
    instance.color = block.color;
    instance.definition = block.definition.clone();
    if let Some(parent) = &block.parent {
        state.parents.insert(id.clone(), parent.clone());
    } else {
        state.parents.remove(id);
    }
    state.local_cells.insert(id.clone(), cell);
    if instance.declared_position != declared_position {
        instance.declared_position = declared_position;
        instance.push_offset = DVec3::ZERO;
        state.pushes.remove(id);
    }
    if is_placed {
        state.blocks.insert(id.clone());
        state.placements.insert(id.clone(), block);
    }
}

pub(super) fn update(state: &mut HostState, items: &Table) -> mlua::Result<bool> {
    blocks::running(state)?;
    if !state.pushes.is_empty() {
        return Ok(false);
    }
    let mut candidates = BTreeMap::<String, Candidate>::new();
    let mut vacated = BTreeSet::new();
    let mut claimed = BTreeMap::<(SceneId, GridCell), String>::new();
    let mut changes = WorldChanges::default();
    for item in items.clone().sequence_values::<Table>() {
        let item = item?;
        if !item.raw_get::<mlua::Value>("node")?.is_nil() {
            continue;
        }
        let candidate = read_placement(state, &item, |id| {
            if let Some(parent) = candidates.get(id) {
                let block = &parent.block;
                Some((block.scene, block.world_position, parent.is_placed))
            } else if let Some(block) = state.placements.get(id) {
                Some((block.scene, block.world_position, true))
            } else {
                let block = state.managed_layout.get(id)?;
                Some((block.scene, block.world_position, false))
            }
        })?;
        let block = &candidate.block;
        let id = &block.id;
        let Some(previous_layout) = state.managed_layout.get(id) else {
            return Ok(false);
        };
        let previous = state.placements.get(id);
        if previous_layout.scene != block.scene
            || previous_layout.parent != block.parent
            || candidate.is_placed != previous.is_some()
        {
            return Ok(false);
        }
        if let Some(old) = previous {
            let space_changed = old.world_position != block.world_position
                || old.definition.occupied_cells != block.definition.occupied_cells
                || old.definition.collidable != block.definition.collidable;
            if space_changed {
                // Keep the full collision and push transaction for continuous bodies
                // and for re-enabling collision under another block.
                if !state.fractional.is_empty()
                    || !block.aligned()
                    || (!old.definition.collidable && block.definition.collidable)
                {
                    return Ok(false);
                }
                if old.definition.collidable {
                    for offset in &old.definition.occupied_cells {
                        vacated.insert((old.scene, old.world_cell.translated(*offset)?));
                    }
                }
                for offset in &block.definition.occupied_cells {
                    let key = (block.scene, block.world_cell.translated(*offset)?);
                    if block.definition.collidable && claimed.insert(key, id.clone()).is_some() {
                        return Ok(false);
                    }
                }
            }
            record_changes(&mut changes, old, block);
        }
        candidates.insert(id.clone(), candidate);
    }
    if claimed
        .keys()
        .any(|key| state.occupied.contains_key(key) && !vacated.contains(key))
    {
        // Resolve blocked events in the same scene order as a structural commit.
        return Ok(false);
    }
    let Some(node_updates) = nodes::prepare_delta(state, items)? else {
        return Ok(false);
    };
    if !node_updates.is_empty() {
        let mut layout = state.nodes.layout.clone();
        for (index, node) in node_updates {
            layout[index] = node;
        }
        changes.nodes = Some(layout);
    }
    if changes != WorldChanges::default() {
        let node_layout = changes.nodes.clone();
        push_command(&mut state.commands, GameCommand::Layout(changes))?;
        if let Some(layout) = node_layout {
            state.nodes.layout = layout;
        }
    }
    for key in vacated {
        if !claimed.contains_key(&key) {
            state.occupied.remove(&key);
        }
    }
    for (key, id) in claimed {
        if state.occupied.get(&key) != Some(&id) {
            state.occupied.insert(key, id);
        }
    }
    for (
        id,
        Candidate {
            block,
            cell,
            declared_position,
            is_placed,
        },
    ) in candidates
    {
        state.managed_layout.insert(id, block.clone());
        store_placement(state, block, cell, declared_position, is_placed);
    }
    Ok(true)
}

pub(super) fn layout(
    lua: &Lua,
    state: &mut HostState,
    handles: &Table,
    items: Table,
) -> mlua::Result<Layout> {
    blocks::running(state)?;
    dense(&items, MAX_SCENE_ITEMS)?;
    let presence = lua.create_table()?;
    let mut placements = BTreeMap::<String, BlockPlacement>::new();
    let mut fractional = BTreeSet::<String>::new();
    let mut ordered = Vec::new();
    let mut placed = BTreeSet::new();
    let mut enabled = BTreeSet::new();
    let mut orders = BTreeMap::<(SceneId, Option<String>), Vec<String>>::new();
    let mut cells = BTreeMap::new();
    let mut occupied = state
        .occupied
        .iter()
        .filter(|(_, id)| !state.managed.contains(*id))
        .map(|(key, id)| (*key, id.clone()))
        .collect::<BTreeMap<_, _>>();
    let external = state
        .instances
        .keys()
        .filter(|id| !state.managed.contains(*id))
        .count();
    if items.raw_len() + external > MAX_SCENE_ITEMS {
        return Err(mlua::Error::runtime(
            "씬의 블록과 노드 한도를 초과했습니다.",
        ));
    }
    for (index, item) in items.clone().sequence_values::<Table>().enumerate() {
        let item = item?;
        if !item.raw_get::<mlua::Value>("node")?.is_nil() {
            continue;
        }
        let candidate = read_placement(state, &item, |id| {
            let parent = placements.get(id)?;
            Some((parent.scene, parent.world_position, placed.contains(id)))
        })?;
        let Candidate {
            block: placement,
            is_placed,
            cell: translated,
            declared_position,
        } = candidate;
        let id = placement.id.clone();
        let scene = placement.scene;
        let parent = placement.parent.clone();
        if is_placed {
            placed.insert(id.clone());
            if placement.definition.collidable
                && state
                    .placements
                    .get(&id)
                    .is_some_and(|old| !old.definition.collidable)
            {
                enabled.insert(id.clone());
            }
        }
        if placements.insert(id.clone(), placement).is_some() {
            return Err(mlua::Error::runtime("같은 블록이 중복 배치됐습니다."));
        }
        cells.insert(id.clone(), (translated, declared_position));
        if is_placed {
            orders.entry((scene, parent)).or_default().push(id.clone());
        }
        presence.raw_set(index + 1, is_placed)?;
        ordered.push(id);
    }

    let mut pushed_external = BTreeMap::new();
    let pushes = if enabled.is_empty() {
        BTreeMap::new()
    } else {
        let mut world = placements.clone();
        let mut present = placed.clone();
        for (id, block) in &state.placements {
            if !state.managed.contains(id) {
                world.insert(id.clone(), block.clone());
                present.insert(id.clone());
            }
        }
        if let Some(pushes) = space::push_out(&mut world, &present, &enabled) {
            for (id, block) in world {
                if state.managed.contains(&id) {
                    placements.insert(id, block);
                } else if state.placements[&id].world_position != block.world_position {
                    pushed_external.insert(id, block);
                }
            }
            pushes
        } else {
            BTreeMap::new()
        }
    };
    if !pushed_external.is_empty() {
        occupied.retain(|_, id| !pushed_external.contains_key(id));
        for block in pushed_external
            .values()
            .filter(|block| block.definition.collidable)
        {
            for offset in &block.definition.occupied_cells {
                occupied.insert(
                    (block.scene, block.world_cell.translated(*offset)?),
                    block.id.clone(),
                );
            }
        }
    }
    for id in ordered.iter().filter(|id| placed.contains(*id)) {
        let block = &placements[id];
        if block.aligned() {
            for offset in &block.definition.occupied_cells {
                let key = (block.scene, block.world_cell.translated(*offset)?);
                if block.definition.collidable
                    && let Some(blocker) = occupied.insert(key, id.clone())
                {
                    return blocked_layout(
                        lua,
                        state,
                        handles,
                        &blocker,
                        placements.get(&blocker),
                        block,
                        key.1,
                    );
                }
            }
        } else {
            for volume in space::volumes(block) {
                GridCell::containing(volume.min)?;
            }
            fractional.insert(id.clone());
        }
    }
    if let Some((blocker, target, hit)) = fractional_collision(&placements, &fractional, &occupied)
    {
        return blocked_layout(
            lua,
            state,
            handles,
            blocker,
            placements.get(blocker),
            target,
            hit,
        );
    }
    let render_nodes = nodes::prepare(state, &items, &placements, &placed)?;
    let mut node_index = 0;
    for (index, item) in items.sequence_values::<Table>().enumerate() {
        if !item?.raw_get::<mlua::Value>("node")?.is_nil() {
            presence.raw_set(index + 1, render_nodes[node_index].placed)?;
            node_index += 1;
        }
    }
    let mut changes = WorldChanges::default();
    changes
        .moves
        .extend(pushed_external.values().map(BlockPlacement::movement));
    if render_nodes != state.nodes.layout {
        changes.nodes = Some(render_nodes.clone());
    }
    for id in &state.managed {
        if state.blocks.contains(id) && !placed.contains(id) {
            changes.despawns.push(id.clone());
        }
    }
    for id in &ordered {
        let block = &placements[id];
        if let Some(old) = state.managed_layout.get(id)
            && (old.parent != block.parent || old.scene != block.scene)
        {
            return Err(mlua::Error::runtime("선언의 배치 부모를 바꿀 수 없습니다."));
        }
        if !placed.contains(id) {
            continue;
        }
        if let Some(old) = state.placements.get(id) {
            if old.parent != block.parent || old.scene != block.scene {
                return Err(mlua::Error::runtime("선언의 배치 부모를 바꿀 수 없습니다."));
            }
            record_changes(&mut changes, old, block);
        } else {
            changes.spawns.push(block.clone());
        }
    }
    let orders = orders
        .into_iter()
        .map(|((scene, parent), children)| BlockOrder {
            scene,
            parent,
            children,
        })
        .collect::<Vec<_>>();
    if orders != state.managed_orders {
        changes.orders = orders.clone();
    }
    let placement_changed = !changes.spawns.is_empty() || !changes.despawns.is_empty();
    if changes != WorldChanges::default() {
        push_command(&mut state.commands, GameCommand::Layout(changes))?;
    }
    nodes::commit(state, render_nodes);
    state.managed_orders = orders;
    state.managed_layout = placements.clone();
    state.occupied = occupied;
    state.fractional = fractional;
    state.placements.extend(pushed_external);
    for id in &state.managed {
        state.blocks.remove(id);
        state.placements.remove(id);
    }
    finish_retirement(state, handles)?;
    for (id, block) in placements {
        let (cell, declared_position) = cells[&id];
        store_placement(state, block, cell, declared_position, placed.contains(&id));
    }
    blocks::remember_pushes(state, pushes);
    if placement_changed {
        invalidate_routes(state);
    }
    Ok(Layout::Applied(presence))
}

pub(super) fn finish_retirement(state: &mut HostState, handles: &Table) -> mlua::Result<()> {
    nodes::finish_retirement(state);
    let mut retired = std::mem::take(&mut state.retiring);
    retired.retain(|id| {
        if state.managed_layout.contains_key(id) {
            // A cleanup can unmount an unrelated root whose layout is still committed.
            state.retiring.insert(id.clone());
            false
        } else {
            true
        }
    });
    for id in &retired {
        state.managed.remove(id);
        state.managed_colors.remove(id);
        state.blocks.remove(id);
        state.instances.remove(id);
        state.placements.remove(id);
        state.parents.remove(id);
        state.local_cells.remove(id);
        if let Some(group) = state.event_nodes.remove(id) {
            state.active_handlers -= group.live.len();
        }
        handles.raw_set(id.as_str(), mlua::Nil)?;
    }
    if !retired.is_empty() {
        state.dirty_nodes.retain(|id| !retired.contains(id));
        invalidate_routes(state);
    }
    Ok(())
}

fn invalidate_routes(state: &mut HostState) {
    state.dispatch_plan = None;
    state.handler_query = None;
    state.routes_dirty = true;
}
