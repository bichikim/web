use super::*;
use components::group;

pub(super) fn validate(kind: &str, options: &Table) -> mlua::Result<()> {
    let fields: &[&str] = match kind {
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
    blocks::plain_record(options, fields)
}

pub(in crate::script) fn boolean(options: &Table, key: &str, default: bool) -> mlua::Result<bool> {
    match options.raw_get::<mlua::Value>(key)? {
        mlua::Value::Nil => Ok(default),
        mlua::Value::Boolean(value) => Ok(value),
        _ => Err(mlua::Error::runtime(format!(
            "{key}는 boolean이어야 합니다."
        ))),
    }
}
pub(in crate::script) fn scalar(
    options: &Table,
    key: &str,
    default: f32,
    min: f32,
    max: f32,
) -> mlua::Result<f32> {
    let value = blocks::optional_number(options, key)?.unwrap_or(default);
    check_range(value, key, min, max)
}

fn check_range(value: f32, key: &str, min: f32, max: f32) -> mlua::Result<f32> {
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
    blocks::optional_number(options, key)?
        .map(|value| check_range(value, key, min, max))
        .transpose()
}

pub(super) fn prepare_items(
    state: &HostState,
    items: Vec<(Table, AnyUserData)>,
    parent_placement: impl Fn(&str) -> Option<(SceneId, bool)>,
) -> mlua::Result<Vec<SceneNode>> {
    let mut output = Vec::with_capacity(items.len());
    let mut ids = BTreeSet::new();
    let mut cameras = BTreeSet::new();
    let mut environments = BTreeSet::new();
    for (item, handle) in items {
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
