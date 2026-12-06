use super::*;
#[path = "nodes/options.rs"]
mod options;
use options::prepare_items;
pub(super) use options::{boolean, scalar};

pub(crate) const DEFAULT_SUN_INTENSITY: f32 = 8_000.;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RenderRange {
    pub min: f32,
    pub max: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum MeshMotionMode {
    Sway,
    Pulse,
    Repeat,
    Once,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MeshMotion {
    pub offset: Vec3,
    pub rotation: Vec3,
    pub parent_space: bool,
    pub period: f32,
    pub phase: f32,
    pub mode: MeshMotionMode,
    pub lod: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum NodeKind {
    PointLight,
    SpotLight,
    Environment,
    Camera,
    Sound,
    Mesh,
}
#[derive(Clone, Debug, PartialEq)]
pub enum NodeValue {
    PointLight {
        color: [f32; 3],
        intensity: f32,
        range: f32,
        shadows: bool,
    },
    SpotLight {
        target: Vec3,
        color: [f32; 3],
        intensity: f32,
        range: f32,
        inner_angle: f32,
        outer_angle: f32,
        shadows: bool,
    },
    Environment {
        ambient_color: [f32; 3],
        ambient_brightness: f32,
        sun_intensity: f32,
        sun_shadows: bool,
        sun_time: Option<f32>,
        sun_shadow_distance: Option<f32>,
        fog: Option<([f32; 3], f32)>,
    },
    Camera {
        target: Vec3,
        fov: f32,
        max_horizontal_fov: Option<f32>,
        active: bool,
    },
    Sound(SoundSettings),
    Mesh {
        model: Arc<ModelAsset>,
        animation: Option<AnimationSpec>,
        color: [f32; 3],
        transform: Transform,
        groups: Arc<[MeshGroup]>,
        render_range: Option<RenderRange>,
        motion: Option<MeshMotion>,
    },
}
#[derive(Clone, Debug, PartialEq)]
pub struct SceneNode {
    pub id: u64,
    pub scene: SceneId,
    pub parent: Option<String>,
    pub position: Vec3,
    pub placed: bool,
    pub value: NodeValue,
}

impl SceneNode {
    pub(crate) fn same_placement(&self, other: &Self) -> bool {
        self.id == other.id
            && self.scene == other.scene
            && self.parent == other.parent
            && self.placed == other.placed
            && match (&self.value, &other.value) {
                (NodeValue::Mesh { groups: left, .. }, NodeValue::Mesh { groups: right, .. }) => {
                    left.iter()
                        .map(|group| group.id)
                        .eq(right.iter().map(|group| group.id))
                }
                (
                    NodeValue::Camera { active: left, .. },
                    NodeValue::Camera { active: right, .. },
                ) => left == right,
                (left, right) => std::mem::discriminant(left) == std::mem::discriminant(right),
            }
    }
}
#[derive(Default)]
pub(super) struct NodeState {
    next: u64,
    live: BTreeMap<u64, NodeKind>,
    retired: BTreeSet<u64>,
    pub layout: Vec<SceneNode>,
    indices: BTreeMap<u64, usize>,
}
struct NodeHandle {
    id: u64,
    owner: Rc<()>,
}
impl UserData for NodeHandle {}

pub(super) fn install(lua: &Lua, host: &Table, data: &Rc<RefCell<HostState>>) -> mlua::Result<()> {
    let state = data.clone();
    host.set(
        "node_options",
        lua.create_function(|_, (kind, options): (String, Table)| {
            options::validate(&kind, &options)
        })?,
    )?;
    host.set(
        "node_id",
        lua.create_function(|_, handle: AnyUserData| Ok(handle.borrow::<NodeHandle>()?.id))?,
    )?;
    host.set(
        "create_node",
        lua.create_function(move |lua, kind: String| {
            let mut state = state.borrow_mut();
            blocks::running(&state)?;
            if state.nodes.live.len() >= MAX_SCENE_ITEMS * 2 {
                return Err(mlua::Error::runtime("씬 노드 한도를 초과했습니다."));
            }
            let kind = match kind.as_str() {
                "light" => NodeKind::PointLight,
                "spot_light" => NodeKind::SpotLight,
                "environment" => NodeKind::Environment,
                "camera" => NodeKind::Camera,
                "sound" => NodeKind::Sound,
                "mesh" => NodeKind::Mesh,
                _ => return Err(mlua::Error::runtime("씬 노드 종류가 유효하지 않습니다.")),
            };
            let id = state
                .nodes
                .next
                .checked_add(1)
                .ok_or_else(|| mlua::Error::runtime("씬 노드 식별자 한도를 초과했습니다."))?;
            let handle = lua.create_userdata(NodeHandle {
                id,
                owner: state.owner.clone(),
            })?;
            state.nodes.next = id;
            state.nodes.live.insert(id, kind);
            Ok(handle)
        })?,
    )?;
    let state = data.clone();
    host.set(
        "retire_node",
        lua.create_function(move |_, handle: AnyUserData| {
            let handle = handle.borrow::<NodeHandle>()?;
            let mut state = state.borrow_mut();
            if !Rc::ptr_eq(&handle.owner, &state.owner) {
                return Err(mlua::Error::runtime("다른 엔진의 씬 노드입니다."));
            }
            state.nodes.retired.insert(handle.id);
            Ok(())
        })?,
    )?;
    Ok(())
}

pub(super) fn prepare(
    state: &HostState,
    items: Vec<(Table, AnyUserData)>,
    placements: &BTreeMap<String, BlockPlacement>,
    placed: &BTreeSet<String>,
) -> mlua::Result<Vec<SceneNode>> {
    prepare_items(state, items, |id| {
        Some((placements.get(id)?.scene, placed.contains(id)))
    })
}

pub(super) fn prepare_delta(
    state: &HostState,
    items: Vec<(Table, AnyUserData)>,
) -> mlua::Result<Option<BTreeMap<usize, SceneNode>>> {
    let nodes = prepare_items(state, items, |id| {
        Some((
            state.managed_layout.get(id)?.scene,
            state.blocks.contains(id),
        ))
    })?;
    let mut updates = BTreeMap::new();
    for node in nodes {
        let Some(&index) = state.nodes.indices.get(&node.id) else {
            return Ok(None);
        };
        let previous = &state.nodes.layout[index];
        if *previous != node {
            if !previous.same_placement(&node) {
                return Ok(None);
            }
            updates.insert(index, node);
        }
    }
    Ok(Some(updates))
}

pub(super) fn layout_changes(previous: &[SceneNode], layout: &[SceneNode]) -> NodeChanges {
    if previous.len() != layout.len() {
        return NodeChanges::Replace(layout.to_vec());
    }
    let mut updates = BTreeMap::new();
    for (index, (previous, node)) in previous.iter().zip(layout).enumerate() {
        if previous != node {
            if !previous.same_placement(node) {
                return NodeChanges::Replace(layout.to_vec());
            }
            updates.insert(index, node.clone());
        }
    }
    if updates.is_empty() {
        NodeChanges::Unchanged
    } else {
        NodeChanges::Update(updates)
    }
}

pub(super) fn commit(state: &mut HostState, layout: Vec<SceneNode>) {
    state.nodes.indices = layout
        .iter()
        .enumerate()
        .map(|(index, node)| (node.id, index))
        .collect();
    state.nodes.layout = layout;
}

pub(super) fn finish_retirement(state: &mut HostState) {
    for id in std::mem::take(&mut state.nodes.retired) {
        if state.nodes.indices.contains_key(&id) {
            state.nodes.retired.insert(id);
        } else {
            state.nodes.live.remove(&id);
        }
    }
}
#[cfg(test)]
impl GameScript {
    pub fn scene_nodes(&self) -> Vec<SceneNode> {
        self.state.borrow().nodes.layout.clone()
    }
}
