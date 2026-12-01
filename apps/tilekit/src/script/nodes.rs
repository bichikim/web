use super::*;
use components::group;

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
            let fields: &[&str] = match kind.as_str() {
                "light" => &[
                    "position",
                    "color",
                    "intensity",
                    "range",
                    "shadows",
                    "placed",
                ],
                "spot_light" => &[
                    "position",
                    "target",
                    "color",
                    "intensity",
                    "range",
                    "inner_angle",
                    "outer_angle",
                    "shadows",
                    "placed",
                ],
                "environment" => &[
                    "ambient_color",
                    "ambient_brightness",
                    "sun_intensity",
                    "sun_shadows",
                    "sun_time",
                    "sun_shadow_distance",
                    "fog",
                    "placed",
                ],
                "camera" => &[
                    "position",
                    "target",
                    "fov",
                    "max_horizontal_fov",
                    "active",
                    "placed",
                ],
                "sound" => &[
                    "clip", "position", "playing", "loop", "volume", "spatial", "placed",
                ],
                "mesh" => &[
                    "model",
                    "offset",
                    "rotation",
                    "scale",
                    "color",
                    "placed",
                    "animation",
                    "on_animation_start",
                    "on_animation_end",
                    "render_range",
                    "motion",
                ],
                _ => return Err(mlua::Error::runtime("지원하지 않는 씬 노드입니다.")),
            };
            blocks::plain_record(&options, fields)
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

pub(super) fn boolean(options: &Table, key: &str, default: bool) -> mlua::Result<bool> {
    match options.raw_get::<mlua::Value>(key)? {
        mlua::Value::Nil => Ok(default),
        mlua::Value::Boolean(value) => Ok(value),
        _ => Err(mlua::Error::runtime(format!(
            "{key}는 boolean이어야 합니다."
        ))),
    }
}
pub(super) fn scalar(
    options: &Table,
    key: &str,
    default: f32,
    min: f32,
    max: f32,
) -> mlua::Result<f32> {
    let value = if options.raw_get::<mlua::Value>(key)?.is_nil() {
        default
    } else {
        blocks::number(options, key)?
    };
    if !(min..=max).contains(&value) {
        return Err(mlua::Error::runtime(format!("{key} 범위를 초과했습니다.")));
    }
    Ok(value)
}
fn position(options: &Table, key: &str, default: Vec3) -> mlua::Result<Vec3> {
    let value = blocks::optional_vector(options, key, default)?;
    if value.abs().max_element() > 1_000_000. {
        return Err(mlua::Error::runtime("씬 노드 좌표 범위를 초과했습니다."));
    }
    Ok(value)
}

fn color(options: &Table, key: &str, default: [f32; 3]) -> mlua::Result<[f32; 3]> {
    Ok(options
        .raw_get::<Option<Table>>(key)?
        .map(blocks::read_color)
        .transpose()?
        .unwrap_or(default))
}

fn fog(options: &Table) -> mlua::Result<Option<([f32; 3], f32)>> {
    let Some(fog) = options.raw_get::<Option<Table>>("fog")? else {
        return Ok(None);
    };
    blocks::plain_record(&fog, &["color", "density"])?;
    let density = scalar(&fog, "density", 0.02, 0., 10.)?;
    let color = color(&fog, "color", [0.55, 0.65, 0.75])?;
    Ok((density > 0.).then_some((color, density)))
}

fn optional_scalar(options: &Table, key: &str, min: f32, max: f32) -> mlua::Result<Option<f32>> {
    if options.raw_get::<mlua::Value>(key)?.is_nil() {
        return Ok(None);
    }
    scalar(options, key, min, min, max).map(Some)
}

pub(super) fn prepare(
    state: &HostState,
    items: &Table,
    placements: &BTreeMap<String, BlockPlacement>,
    placed: &BTreeSet<String>,
) -> mlua::Result<Vec<SceneNode>> {
    prepare_items(state, items, |id| {
        Some((placements.get(id)?.scene, placed.contains(id)))
    })
}

pub(super) fn prepare_delta(
    state: &HostState,
    items: &Table,
) -> mlua::Result<Option<Vec<(usize, SceneNode)>>> {
    let nodes = prepare_items(state, items, |id| {
        Some((
            state.managed_layout.get(id)?.scene,
            state.blocks.contains(id),
        ))
    })?;
    let mut updates = Vec::new();
    for node in nodes {
        let Some(&index) = state.nodes.indices.get(&node.id) else {
            return Ok(None);
        };
        let previous = &state.nodes.layout[index];
        let active_camera =
            |node: &SceneNode| matches!(node.value, NodeValue::Camera { active: true, .. });
        if previous.scene != node.scene
            || previous.parent != node.parent
            || previous.placed != node.placed
            || active_camera(previous) != active_camera(&node)
        {
            return Ok(None);
        }
        if *previous != node {
            updates.push((index, node));
        }
    }
    Ok(Some(updates))
}

fn prepare_items(
    state: &HostState,
    items: &Table,
    parent_placement: impl Fn(&str) -> Option<(SceneId, bool)>,
) -> mlua::Result<Vec<SceneNode>> {
    let mut output = Vec::new();
    let mut ids = BTreeSet::new();
    let mut cameras = BTreeSet::new();
    let mut environments = BTreeSet::new();
    for item in items.clone().sequence_values::<Table>() {
        let item = item?;
        if item.raw_get::<mlua::Value>("node")?.is_nil() {
            continue;
        }
        let handle: AnyUserData = item.raw_get("node")?;
        let handle = handle.borrow::<NodeHandle>()?;
        if !Rc::ptr_eq(&handle.owner, &state.owner)
            || state.nodes.retired.contains(&handle.id)
            || !ids.insert(handle.id)
        {
            return Err(mlua::Error::runtime("유효하지 않은 씬 노드입니다."));
        }
        let kind = state
            .nodes
            .live
            .get(&handle.id)
            .ok_or_else(|| mlua::Error::runtime("제거된 씬 노드입니다."))?;
        let scene: AnyUserData = item.raw_get("scene")?;
        let scene = scene.borrow::<scenes::SceneHandle>()?;
        if !state.scenes.contains(&scene.id) || !std::ptr::eq(scene.state.as_ptr(), state) {
            return Err(mlua::Error::runtime("다른 엔진의 씬입니다."));
        }
        let parent: Option<AnyUserData> = item.raw_get("parent")?;
        let parent = parent
            .map(|value| value.borrow::<BlockHandle>().map(|block| block.id.clone()))
            .transpose()?;
        let parent_placed = if let Some(id) = &parent {
            let (parent_scene, parent_placed) = parent_placement(id)
                .ok_or_else(|| mlua::Error::runtime("씬 노드의 부모가 없습니다."))?;
            if parent_scene != scene.id {
                return Err(mlua::Error::runtime("부모와 다른 씬입니다."));
            }
            parent_placed
        } else {
            true
        };
        let options: Table = item.raw_get("options")?;
        let frame = group::for_item(&item)?;
        let point = |value| frame.as_ref().map_or(Ok(value), |frame| frame.point(value));
        let is_placed = boolean(&options, "placed", true)?
            && frame.as_ref().is_none_or(|frame| frame.placed)
            && parent_placed;
        let (position, value) = match kind {
            NodeKind::PointLight => (
                point(position(&options, "position", Vec3::new(2., 4., 2.))?)?,
                NodeValue::PointLight {
                    color: color(&options, "color", [1.; 3])?,
                    intensity: scalar(&options, "intensity", 1_000_000., 0., 100_000_000.)?,
                    range: scalar(&options, "range", 20., 0.01, 10_000.)?,
                    shadows: boolean(&options, "shadows", false)?,
                },
            ),
            NodeKind::SpotLight => {
                let position = point(position(&options, "position", Vec3::new(2., 4., 2.))?)?;
                let target = point(position_for_target(&options)?)?;
                if position.distance_squared(target) < 0.000001 {
                    return Err(mlua::Error::runtime(
                        "스포트라이트의 위치와 주시 대상은 달라야 합니다.",
                    ));
                }
                let outer_angle = scalar(&options, "outer_angle", 35., 0.1, 89.)?;
                let inner_angle =
                    scalar(&options, "inner_angle", 0.5 * outer_angle, 0., outer_angle)?;
                (
                    position,
                    NodeValue::SpotLight {
                        target,
                        color: color(&options, "color", [1.; 3])?,
                        intensity: scalar(&options, "intensity", 500_000., 0., 100_000_000.)?,
                        range: scalar(&options, "range", 12., 0.01, 10_000.)?,
                        inner_angle,
                        outer_angle,
                        shadows: boolean(&options, "shadows", false)?,
                    },
                )
            }
            NodeKind::Environment => {
                if parent.is_some() {
                    return Err(mlua::Error::runtime(
                        "SceneEnvironment는 씬 루트에 배치해야 합니다.",
                    ));
                }
                if is_placed && !environments.insert(scene.id) {
                    return Err(mlua::Error::runtime("씬의 환경 설정은 하나여야 합니다."));
                }
                (
                    Vec3::ZERO,
                    NodeValue::Environment {
                        ambient_color: color(&options, "ambient_color", [1.; 3])?,
                        ambient_brightness: scalar(
                            &options,
                            "ambient_brightness",
                            80.,
                            0.,
                            100_000.,
                        )?,
                        sun_intensity: scalar(
                            &options,
                            "sun_intensity",
                            DEFAULT_SUN_INTENSITY,
                            0.,
                            1_000_000.,
                        )?,
                        sun_shadows: boolean(&options, "sun_shadows", false)?,
                        sun_time: optional_scalar(&options, "sun_time", 0., 24.)?,
                        sun_shadow_distance: optional_scalar(
                            &options,
                            "sun_shadow_distance",
                            1.,
                            10_000.,
                        )?,
                        fog: fog(&options)?,
                    },
                )
            }
            NodeKind::Camera => {
                let position = point(position(&options, "position", Vec3::new(4., 3., 6.))?)?;
                let target = point(position_for_target(&options)?)?;
                if position.distance_squared(target) < 0.000001 {
                    return Err(mlua::Error::runtime(
                        "카메라 위치와 주시 대상은 달라야 합니다.",
                    ));
                }
                let active = boolean(&options, "active", true)?;
                if is_placed && active && !cameras.insert(scene.id) {
                    return Err(mlua::Error::runtime("씬의 활성 카메라는 하나여야 합니다."));
                }
                (
                    position,
                    NodeValue::Camera {
                        target,
                        fov: scalar(&options, "fov", 45., 1., 170.)?,
                        max_horizontal_fov: optional_scalar(
                            &options,
                            "max_horizontal_fov",
                            1.,
                            170.,
                        )?,
                        active,
                    },
                )
            }
            NodeKind::Sound => (
                point(position(&options, "position", Vec3::ZERO)?)?,
                NodeValue::Sound(sound::settings(state, &options, parent.is_some())?),
            ),
            NodeKind::Mesh => {
                if parent.is_none() {
                    return Err(mlua::Error::runtime("Mesh는 Block의 자식이어야 합니다."));
                }
                let model = models::read(state, &options.raw_get("model")?)?;
                let animation = models::animation(state, Some(&model), &options)?;
                let color = options
                    .raw_get::<Option<Table>>("color")?
                    .map(blocks::read_color)
                    .transpose()?
                    .unwrap_or(model.color);
                let transform = models::read_transform(&options, "offset", "rotation", "scale")?;
                let render_range = options
                    .raw_get::<Option<Table>>("render_range")?
                    .as_ref()
                    .map(read_render_range)
                    .transpose()?;
                let position = point(transform.translation)?;
                let (transform, groups) = match &frame {
                    Some(frame) => frame.mesh(transform, position)?,
                    None => (transform, Arc::default()),
                };
                (
                    position,
                    NodeValue::Mesh {
                        model,
                        animation,
                        color,
                        transform,
                        groups,
                        render_range,
                        motion: options
                            .raw_get::<Option<Table>>("motion")?
                            .as_ref()
                            .map(read_motion)
                            .transpose()?,
                    },
                )
            }
        };
        output.push(SceneNode {
            id: handle.id,
            scene: scene.id,
            parent,
            position,
            placed: is_placed,
            value,
        });
    }
    Ok(output)
}
fn position_for_target(options: &Table) -> mlua::Result<Vec3> {
    position(options, "target", Vec3::splat(0.5))
}

fn read_render_range(options: &Table) -> mlua::Result<RenderRange> {
    const LIMIT: f32 = 1_000_000.;
    blocks::plain_record(options, &["min", "max"])?;
    let min = scalar(options, "min", 0., 0., LIMIT)?;
    let max = scalar(options, "max", LIMIT, 0., LIMIT)?;
    if min >= max {
        return Err(mlua::Error::runtime(
            "render_range의 min은 max보다 작아야 합니다.",
        ));
    }
    Ok(RenderRange { min, max })
}

fn read_motion(options: &Table) -> mlua::Result<MeshMotion> {
    blocks::plain_record(
        options,
        &[
            "offset",
            "rotation",
            "rotation_space",
            "period",
            "phase",
            "mode",
            "lod",
        ],
    )?;
    let offset = blocks::optional_vector(options, "offset", Vec3::ZERO)?;
    let degrees = blocks::optional_vector(options, "rotation", Vec3::ZERO)?;
    if offset.abs().max_element() > 100. || degrees.abs().max_element() > 360. {
        return Err(mlua::Error::runtime(
            "모션 오프셋은 축별 100칸, 회전은 360도 이하여야 합니다.",
        ));
    }
    let mode = match options.raw_get::<Option<String>>("mode")?.as_deref() {
        None | Some("sway") => MeshMotionMode::Sway,
        Some("pulse") => MeshMotionMode::Pulse,
        Some("repeat") => MeshMotionMode::Repeat,
        Some("once") => MeshMotionMode::Once,
        _ => {
            return Err(mlua::Error::runtime(
                "motion.mode는 sway, pulse, repeat, once 중 하나여야 합니다.",
            ));
        }
    };
    let parent_space = match options
        .raw_get::<Option<String>>("rotation_space")?
        .as_deref()
    {
        None | Some("local") => false,
        Some("parent") => true,
        _ => {
            return Err(mlua::Error::runtime(
                "motion.rotation_space는 local 또는 parent여야 합니다.",
            ));
        }
    };
    Ok(MeshMotion {
        offset,
        rotation: degrees * (std::f32::consts::PI / 180.),
        parent_space,
        period: scalar(options, "period", 2., 0.1, 120.)?,
        phase: scalar(options, "phase", 0., 0., 1.)?,
        mode,
        lod: boolean(options, "lod", true)?,
    })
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
