#[path = "blocks/input.rs"]
mod input;
pub(super) use input::{
    cell, number, optional_number, optional_vector, plain_record, position, read_color,
    read_definition,
};

use super::*;
use bevy::math::DVec3;

pub(super) const MAX_CELLS: usize = 16;
pub(super) const MAX_COORDINATE: i32 = 1_000_000;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
pub struct GridCell {
    pub x: i32,
    pub y: i32,
    pub z: i32,
}

impl GridCell {
    pub fn position(self) -> Vec3 {
        Vec3::new(self.x as f32, self.y as f32, self.z as f32)
    }

    pub(super) fn containing(position: DVec3) -> mlua::Result<Self> {
        if !position.is_finite() || position.abs().max_element() > f64::from(MAX_COORDINATE) {
            return Err(mlua::Error::runtime("격자 좌표 범위를 초과했습니다."));
        }
        let cell = position.floor().as_ivec3();
        Ok(Self {
            x: cell.x,
            y: cell.y,
            z: cell.z,
        })
    }

    pub(super) fn translated(self, other: Self) -> mlua::Result<Self> {
        let cell = Self {
            x: self.x + other.x,
            y: self.y + other.y,
            z: self.z + other.z,
        };
        if [cell.x, cell.y, cell.z]
            .into_iter()
            .any(|v| v.abs() > MAX_COORDINATE)
        {
            return Err(mlua::Error::runtime("격자 좌표 범위를 초과했습니다."));
        }
        Ok(cell)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockDefinition {
    pub model: Option<Arc<ModelAsset>>,
    pub animation: Option<AnimationSpec>,
    pub model_offset: Vec3,
    pub model_scale: Vec3,
    pub model_rotation: Quat,
    pub occupied_cells: Vec<GridCell>,
    pub collidable: bool,
}

impl BlockDefinition {
    pub fn default_color(&self) -> [f32; 3] {
        self.model.as_ref().map_or([1.; 3], |model| model.color)
    }

    pub fn model_transform(&self) -> Transform {
        Transform {
            translation: self.model_offset,
            rotation: self.model_rotation,
            scale: self.model_scale,
        }
    }

    pub(super) fn same_visuals(&self, other: &Self) -> bool {
        self.model == other.model
            && self.animation == other.animation
            && self.model_transform() == other.model_transform()
            && self.occupied_cells == other.occupied_cells
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockPlacement {
    pub id: String,
    pub parent: Option<String>,
    pub scene: SceneId,
    pub position: Vec3,
    pub world_cell: GridCell,
    pub world_position: DVec3,
    pub definition: Arc<BlockDefinition>,
    pub color: [f32; 3],
}

impl BlockPlacement {
    pub(super) fn aligned(&self) -> bool {
        self.world_position == self.world_cell.position().as_dvec3()
    }

    pub(super) fn movement(&self) -> BlockMove {
        BlockMove {
            target: self.id.clone(),
            position: self.position,
            world_cell: self.world_cell,
            world_position: self.world_position,
        }
    }
}

pub(super) struct BlockInstance {
    pub(super) definition: Arc<BlockDefinition>,
    pub(super) color: [f32; 3],
    pub(super) declared_position: DVec3,
    pub(super) push_offset: DVec3,
}

pub(super) struct PlacementRequest {
    scene: SceneId,
    cell: GridCell,
    parent: Option<String>,
    world_cell: GridCell,
    occupied: Vec<GridCell>,
}

pub(super) fn running(state: &HostState) -> mlua::Result<()> {
    if state.evaluating > 0 {
        return Err(mlua::Error::runtime(
            "반응성 조회 중 엔진 변경을 요청할 수 없습니다.",
        ));
    }
    if !matches!(state.phase, Phase::Starting | Phase::Running) {
        return Err(mlua::Error::runtime("스크립트가 실행 중이 아닙니다."));
    }
    Ok(())
}

pub(super) fn create_instance(
    lua: &Lua,
    state: &mut HostState,
    owner: &Rc<RefCell<HostState>>,
    handles: &Table,
    definition: Arc<BlockDefinition>,
) -> mlua::Result<(AnyUserData, String)> {
    let imperative = state.instances.len() - state.managed.len();
    if imperative >= MAX_COMMANDS || state.instances.len() >= MAX_SCENE_ITEMS {
        return Err(mlua::Error::runtime(
            "블록 인스턴스 생성 한도를 초과했습니다.",
        ));
    }
    create_with_limit(lua, state, owner, handles, definition, MAX_SCENE_ITEMS)
}

pub(super) fn create_managed(
    lua: &Lua,
    state: &mut HostState,
    owner: &Rc<RefCell<HostState>>,
    handles: &Table,
    definition: Arc<BlockDefinition>,
) -> mlua::Result<(AnyUserData, String)> {
    create_with_limit(lua, state, owner, handles, definition, MAX_SCENE_ITEMS * 2)
}

fn create_with_limit(
    lua: &Lua,
    state: &mut HostState,
    owner: &Rc<RefCell<HostState>>,
    handles: &Table,
    definition: Arc<BlockDefinition>,
    limit: usize,
) -> mlua::Result<(AnyUserData, String)> {
    if state.instances.len() >= limit {
        return Err(mlua::Error::runtime(
            "블록 인스턴스 생성 한도를 초과했습니다.",
        ));
    }
    let id = format!("block-{}", state.next_instance);
    state.next_instance = state
        .next_instance
        .checked_add(1)
        .ok_or_else(|| mlua::Error::runtime("인스턴스 ID 범위를 초과했습니다."))?;
    let handle = lua.create_userdata(BlockHandle {
        id: id.clone(),
        state: owner.clone(),
    })?;
    let node = lua.create_table_from([
        ("current_target", mlua::Value::UserData(handle.clone())),
        (
            "subscriptions",
            mlua::Value::Table(state.empty_subscriptions.clone()),
        ),
    ])?;
    handles.raw_set(id.clone(), handle.clone())?;
    state.instances.insert(
        id.clone(),
        BlockInstance {
            color: definition.default_color(),
            definition,
            declared_position: DVec3::ZERO,
            push_offset: DVec3::ZERO,
        },
    );
    state.event_nodes.insert(id.clone(), EventNode::new(node));
    Ok((handle, id))
}

pub(super) fn prepare_placement(
    state: &HostState,
    owner: &Rc<RefCell<HostState>>,
    definition: &BlockDefinition,
    scene: SceneId,
    options: &Table,
) -> mlua::Result<PlacementRequest> {
    if state.commands.len() >= MAX_COMMANDS {
        return Err(mlua::Error::runtime("이벤트당 명령은 16개까지 허용합니다."));
    }
    let local_cell = cell(options.raw_get("cell")?)?;
    let parent: Option<AnyUserData> = options.raw_get("parent")?;
    let parent = parent
        .map(|value| {
            let parent = value.borrow::<BlockHandle>()?;
            if !Rc::ptr_eq(&parent.state, owner) || !state.blocks.contains(&parent.id) {
                return Err(mlua::Error::runtime(
                    "부모 블록은 먼저 스폰되어 있어야 합니다.",
                ));
            }
            if state.managed.contains(&parent.id) {
                return Err(mlua::Error::runtime(
                    "선언형 부모의 자식은 선언 트리에서 관리하세요.",
                ));
            }
            if state.placements[&parent.id].scene != scene {
                return Err(mlua::Error::runtime("부모 블록은 같은 씬에 있어야 합니다."));
            }
            Ok(parent.id.clone())
        })
        .transpose()?;
    let world_cell = if let Some(parent) = &parent {
        state.placements[parent].world_cell.translated(local_cell)?
    } else {
        local_cell
    };
    let mut occupied = definition
        .occupied_cells
        .iter()
        .map(|offset| world_cell.translated(*offset))
        .collect::<mlua::Result<Vec<_>>>()?;
    if !definition.collidable {
        occupied.clear();
    }
    if occupied
        .iter()
        .any(|cell| space::blocker_at(state, scene, *cell).is_some())
    {
        return Err(mlua::Error::runtime("이미 점유된 격자 셀입니다."));
    }
    Ok(PlacementRequest {
        scene,
        cell: local_cell,
        parent,
        world_cell,
        occupied,
    })
}

pub(super) fn subtree(state: &HostState, root: &str) -> Vec<String> {
    let mut ids = vec![root.to_string()];
    let mut index = 0;
    while index < ids.len() {
        let children = state
            .parents
            .iter()
            .filter(|(_, parent)| **parent == ids[index])
            .map(|(child, _)| child.clone())
            .collect::<Vec<_>>();
        ids.extend(children);
        index += 1;
    }
    ids
}

fn placed_instance(
    state: &HostState,
    id: &str,
    scene: SceneId,
    parent: Option<String>,
    cell: GridCell,
    world_cell: GridCell,
) -> BlockPlacement {
    let instance = &state.instances[id];
    BlockPlacement {
        id: id.into(),
        scene,
        parent,
        position: cell.position(),
        world_cell,
        world_position: world_cell.position().as_dvec3(),
        color: instance.color,
        definition: instance.definition.clone(),
    }
}

pub(super) fn spawn_instance(
    state: &mut HostState,
    id: &str,
    request: PlacementRequest,
) -> mlua::Result<()> {
    let ids = subtree(state, id);
    let mut placements = vec![placed_instance(
        state,
        id,
        request.scene,
        request.parent.clone(),
        request.cell,
        request.world_cell,
    )];
    let mut reserved = request.occupied.iter().copied().collect::<BTreeSet<_>>();
    for child in ids.iter().skip(1) {
        let parent = &state.parents[child];
        let parent_cell = placements
            .iter()
            .find(|block| &block.id == parent)
            .unwrap()
            .world_cell;
        let cell = state.local_cells[child];
        let world_cell = parent_cell.translated(cell)?;
        let placement = placed_instance(
            state,
            child,
            request.scene,
            Some(parent.clone()),
            cell,
            world_cell,
        );
        for offset in &placement.definition.occupied_cells {
            let occupied = world_cell.translated(*offset)?;
            if placement.definition.collidable
                && (space::blocker_at(state, request.scene, occupied).is_some()
                    || !reserved.insert(occupied))
            {
                return Err(mlua::Error::runtime("이미 점유된 격자 셀입니다."));
            }
        }
        placements.push(placement);
    }
    let command = if placements.len() == 1 {
        GameCommand::Spawn(placements[0].clone())
    } else {
        GameCommand::SpawnTree(placements.clone())
    };
    push_command(&mut state.commands, command)?;
    if let Some(parent) = request.parent {
        state.parents.insert(id.into(), parent);
    } else {
        state.parents.remove(id);
    }
    state.local_cells.insert(id.into(), request.cell);
    for placement in placements {
        if placement.definition.collidable {
            for offset in &placement.definition.occupied_cells {
                let cell = placement.world_cell.translated(*offset)?;
                state
                    .occupied
                    .insert((placement.scene, cell), placement.id.clone());
            }
        }
        state.blocks.insert(placement.id.clone());
        state.placements.insert(placement.id.clone(), placement);
    }
    state.dispatch_plan = None;
    state.handler_query = None;
    Ok(())
}

pub(super) fn set_color(state: &mut HostState, id: &str, color: [f32; 3]) -> mlua::Result<()> {
    running(state)?;
    if !state.instances.contains_key(id) {
        return Err(mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."));
    }
    if state.managed_colors.contains(id) {
        return Err(mlua::Error::runtime(
            "선언형 color는 연결된 signal로 변경하세요.",
        ));
    }
    if state.blocks.contains(id) {
        push_command(
            &mut state.commands,
            GameCommand::SetColor(ColorChange {
                target: id.into(),
                color,
            }),
        )?;
    }
    state.instances.get_mut(id).unwrap().color = color;
    if let Some(placement) = state.placements.get_mut(id) {
        placement.color = color;
    }
    Ok(())
}

pub(super) fn set_collidable(
    state: &mut HostState,
    id: &str,
    collidable: bool,
) -> mlua::Result<bool> {
    running(state)?;
    if state.managed.contains(id) {
        return Err(mlua::Error::runtime(
            "선언형 collidable은 연결된 signal로 변경하세요.",
        ));
    }
    let instance = state
        .instances
        .get(id)
        .ok_or_else(|| mlua::Error::runtime("존재하지 않는 블록 인스턴스입니다."))?;
    if instance.definition.collidable == collidable {
        return Ok(true);
    }
    let mut definition = (*instance.definition).clone();
    definition.collidable = collidable;
    let definition = Arc::new(definition);
    if let Some(placement) = state.placements.get(id) {
        let keys = placement
            .definition
            .occupied_cells
            .iter()
            .map(|offset| Ok((placement.scene, placement.world_cell.translated(*offset)?)))
            .collect::<mlua::Result<Vec<_>>>()?;
        if collidable {
            if keys
                .iter()
                .any(|(scene, cell)| space::blocker_at(state, *scene, *cell).is_some())
            {
                return enable_with_push(state, id, definition);
            }
            state
                .occupied
                .extend(keys.into_iter().map(|key| (key, id.to_owned())));
        } else {
            for key in keys {
                state.occupied.remove(&key);
            }
        }
    }
    state.instances.get_mut(id).unwrap().definition = definition.clone();
    if let Some(placement) = state.placements.get_mut(id) {
        placement.definition = definition;
    }
    Ok(true)
}

fn enable_with_push(
    state: &mut HostState,
    id: &str,
    definition: Arc<BlockDefinition>,
) -> mlua::Result<bool> {
    let mut placements = state.placements.clone();
    placements.get_mut(id).unwrap().definition = definition.clone();
    let Some(pushes) =
        space::push_out(&mut placements, &state.blocks, &BTreeSet::from([id.into()]))
    else {
        return Ok(false);
    };
    let moved = placements
        .values()
        .filter(|block| state.placements[&block.id].world_position != block.world_position)
        .collect::<Vec<_>>();
    let mut occupied = state.occupied.clone();
    let mut fractional = state.fractional.clone();
    occupied.retain(|_, owner| !moved.iter().any(|block| block.id == *owner));
    for block in moved.iter().copied().chain([&placements[id]]) {
        if !block.aligned() {
            fractional.insert(block.id.clone());
            continue;
        }
        fractional.remove(&block.id);
        if !block.definition.collidable {
            continue;
        }
        for offset in &block.definition.occupied_cells {
            let cell = block.world_cell.translated(*offset)?;
            if occupied
                .insert((block.scene, cell), block.id.clone())
                .is_some()
            {
                return Ok(false);
            }
        }
    }
    push_command(
        &mut state.commands,
        GameCommand::Layout(WorldChanges {
            moves: moved.into_iter().map(BlockPlacement::movement).collect(),
            ..WorldChanges::default()
        }),
    )?;
    state.occupied = occupied;
    state.fractional = fractional;
    state.placements = placements;
    state.instances.get_mut(id).unwrap().definition = definition;
    remember_pushes(state, pushes);
    Ok(true)
}

pub(super) fn remember_pushes(state: &mut HostState, pushes: BTreeMap<String, DVec3>) {
    for (id, delta) in pushes {
        if state.managed.contains(&id) {
            state.instances.get_mut(&id).unwrap().push_offset += delta;
            *state.pushes.entry(id).or_insert(DVec3::ZERO) += delta;
        } else {
            let cell = state.local_cells.get_mut(&id).unwrap();
            let delta = delta.as_ivec3();
            cell.x += delta.x;
            cell.y += delta.y;
            cell.z += delta.z;
        }
    }
}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
    handles: &Table,
) -> mlua::Result<()> {
    let create_state = state.clone();
    let create_handles = handles.clone();
    engine.set(
        "create_block",
        lua.create_function(move |lua, definition: Table| {
            let mut state = create_state.borrow_mut();
            running(&state)?;
            let definition = read_definition(&state, &definition, false)?;
            create_instance(lua, &mut state, &create_state, &create_handles, definition)
                .map(|(handle, _)| handle)
        })?,
    )?;
    Ok(())
}
