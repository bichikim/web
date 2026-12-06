use super::*;
use crate::script::{DEFAULT_SUN_INTENSITY, NodeValue, SceneId, SceneNode};
use bevy::camera::CameraUpdateSystems;
use bevy::light::{CascadeShadowConfig, CascadeShadowConfigBuilder};
use bevy::window::PrimaryWindow;

#[derive(Component, Clone, Copy, PartialEq)]
struct CameraFit {
    vertical: f32,
    max_horizontal: f32,
}

impl CameraFit {
    fn vertical_fov(self, window: &Window) -> f32 {
        let aspect = window.width().max(1.) / window.height().max(1.);
        self.vertical
            .min(2. * ((self.max_horizontal / 2.).tan() / aspect).atan())
    }
}

pub(crate) fn install_camera_fit(app: &mut App) {
    app.add_systems(PostUpdate, fit_cameras.before(CameraUpdateSystems));
}

fn fit_cameras(
    window: Query<&Window, With<PrimaryWindow>>,
    mut cameras: Query<(&CameraFit, &mut Projection)>,
) {
    if let Ok(window) = window.single() {
        for (fit, mut projection) in &mut cameras {
            set_camera_fov(&mut projection, fit.vertical_fov(window));
        }
    }
}

fn set_camera_fov(projection: &mut Mut<Projection>, fov: f32) {
    if let Projection::Perspective(current) = &**projection
        && current.fov != fov
        && let Projection::Perspective(current) = &mut **projection
    {
        current.fov = fov;
    }
}

#[derive(Component)]
pub(super) struct ManagedNode(pub(super) u64);
#[derive(Component)]
pub(super) struct DefaultCamera;
#[derive(Component, Default)]
pub(super) struct DefaultLight {
    rotation: Quat,
    shadow_distance: Option<f32>,
}

impl DefaultLight {
    pub(super) fn new(rotation: Quat) -> Self {
        Self {
            rotation,
            shadow_distance: None,
        }
    }
}

fn aim(position: Vec3, target: Vec3) -> Transform {
    let direction = (target - position).normalize();
    let up = if direction.dot(Vec3::Y).abs() > 0.999 {
        Vec3::Z
    } else {
        Vec3::Y
    };
    Transform::from_translation(position).looking_at(target, up)
}

pub(super) fn validate(
    registry: &SceneRegistry,
    changes: &NodeChanges,
    refresh_all: bool,
    scenes: &std::collections::BTreeSet<SceneId>,
    scene_of: impl Fn(&str) -> Option<SceneId>,
) -> Result<(), String> {
    let items = match changes {
        NodeChanges::Replace(items) => items,
        NodeChanges::Unchanged => &registry.node_layout,
        NodeChanges::Update(updates) => {
            for (index, node) in updates {
                if registry
                    .node_layout
                    .get(*index)
                    .is_none_or(|old| !old.same_placement(node))
                {
                    return Err("씬 노드의 기존 배치와 갱신 대상이 일치하지 않습니다.".into());
                }
            }
            if !refresh_all {
                return Ok(());
            }
            &registry.node_layout
        }
    };
    let mut ids = std::collections::BTreeSet::new();
    let mut cameras = std::collections::BTreeSet::new();
    let mut environments = std::collections::BTreeSet::new();
    for node in items {
        if !ids.insert(node.id)
            || !scenes.contains(&node.scene)
            || (node.placed
                && node
                    .parent
                    .as_ref()
                    .is_some_and(|parent| scene_of(parent) != Some(node.scene)))
        {
            return Err("씬 노드의 씬·부모·식별자가 유효하지 않습니다.".into());
        }
        if node.placed
            && matches!(node.value, NodeValue::Camera { active: true, .. })
            && !cameras.insert(node.scene)
        {
            return Err("씬의 활성 카메라가 중복됐습니다.".into());
        }
        if matches!(node.value, NodeValue::Environment { .. })
            && (node.parent.is_some() || (node.placed && !environments.insert(node.scene)))
        {
            return Err("씬 환경 설정의 배치가 유효하지 않습니다.".into());
        }
    }
    Ok(())
}

pub(super) fn apply(
    world: &mut World,
    registry: &mut SceneRegistry,
    changes: NodeChanges,
    active: SceneId,
    refresh_all: bool,
) {
    let mut sync = NodeSync {
        active,
        render_shadows: world
            .get_resource::<super::ShadowRendering>()
            .is_none_or(|quality| quality.0),
        used_groups: std::collections::BTreeSet::new(),
    };
    match changes {
        NodeChanges::Unchanged => {}
        NodeChanges::Replace(layout) => registry.node_layout = layout,
        NodeChanges::Update(updates) if !refresh_all => {
            let mut environment_changed = false;
            for (index, node) in updates {
                if node != registry.node_layout[index] && node.placed {
                    sync.node(world, registry, &node);
                    environment_changed |=
                        node.scene == active && matches!(node.value, NodeValue::Environment { .. });
                }
                registry.node_layout[index] = node;
            }
            if environment_changed {
                apply_environment(world, environment(&registry.node_layout, active));
            }
            return;
        }
        NodeChanges::Update(updates) => {
            for (index, node) in updates {
                registry.node_layout[index] = node;
            }
        }
    }

    let layout = std::mem::take(&mut registry.node_layout);
    let wanted = layout
        .iter()
        .filter(|node| node.placed)
        .map(|node| node.id)
        .collect::<std::collections::BTreeSet<_>>();
    registry.nodes.retain(|id, entity| {
        if wanted.contains(id) && world.get_entity(*entity).is_ok() {
            return true;
        }
        if let Ok(entity) = world.get_entity_mut(*entity) {
            entity.despawn();
        }
        false
    });
    for node in layout.iter().filter(|node| node.placed) {
        sync.node(world, registry, node);
    }
    registry.mesh_groups.retain_used(world, &sync.used_groups);
    let camera = layout.iter().any(|node| {
        node.placed
            && node.scene == active
            && matches!(node.value, NodeValue::Camera { active: true, .. })
    });
    for mut value in world
        .query_filtered::<&mut Camera, With<DefaultCamera>>()
        .iter_mut(world)
    {
        if value.is_active == camera {
            value.is_active = !camera;
        }
    }
    apply_environment(world, environment(&layout, active));
    registry.node_layout = layout;
}

struct NodeSync {
    active: SceneId,
    render_shadows: bool,
    used_groups: std::collections::BTreeSet<groups::GroupKey>,
}

impl NodeSync {
    fn node(&mut self, world: &mut World, registry: &mut SceneRegistry, node: &SceneNode) {
        let parent = node
            .parent
            .as_ref()
            .map(|id| registry.blocks[id])
            .unwrap_or(registry.scenes[&node.scene]);
        let render_parent = match &node.value {
            NodeValue::Mesh { groups, .. } => {
                registry
                    .mesh_groups
                    .parent(world, parent, groups, &mut self.used_groups)
            }
            _ => parent,
        };
        let entity = registry.nodes.entry(node.id).or_insert_with(|| {
            world
                .spawn((
                    ManagedNode(node.id),
                    Transform::default(),
                    ChildOf(render_parent),
                ))
                .id()
        });
        match node.value {
            NodeValue::PointLight {
                color: [r, g, b],
                intensity,
                range,
                shadows,
            } => {
                world.entity_mut(*entity).insert((
                    PointLight {
                        color: Color::srgb(r, g, b),
                        intensity: if node.scene == self.active {
                            intensity
                        } else {
                            0.
                        },
                        range,
                        shadow_maps_enabled: self.render_shadows
                            && node.scene == self.active
                            && shadows,
                        ..default()
                    },
                    Transform::from_translation(node.position),
                ));
            }
            NodeValue::SpotLight {
                target,
                color: [r, g, b],
                intensity,
                range,
                inner_angle,
                outer_angle,
                shadows,
            } => {
                world.entity_mut(*entity).insert((
                    SpotLight {
                        color: Color::srgb(r, g, b),
                        intensity: if node.scene == self.active {
                            intensity
                        } else {
                            0.
                        },
                        range,
                        inner_angle: inner_angle.to_radians(),
                        outer_angle: outer_angle.to_radians(),
                        shadow_maps_enabled: self.render_shadows
                            && node.scene == self.active
                            && shadows,
                        ..default()
                    },
                    aim(node.position, target),
                ));
            }
            NodeValue::Environment { .. } => {}
            NodeValue::Camera {
                target,
                fov,
                max_horizontal_fov,
                active: is_active,
            } => {
                let enabled = node.scene == self.active && is_active;
                let fov = fov.to_radians();
                let fit = max_horizontal_fov.map(|limit| CameraFit {
                    vertical: fov,
                    max_horizontal: limit.to_radians(),
                });
                let fov = fit
                    .and_then(|fit| {
                        world
                            .query_filtered::<&Window, With<PrimaryWindow>>()
                            .single(world)
                            .ok()
                            .map(|window| fit.vertical_fov(window))
                    })
                    .unwrap_or(fov);
                if let Some(fit) = fit {
                    if let Some(mut current) = world.get_mut::<CameraFit>(*entity) {
                        current.set_if_neq(fit);
                    } else {
                        world.entity_mut(*entity).insert(fit);
                    }
                } else if world.get::<CameraFit>(*entity).is_some() {
                    world.entity_mut(*entity).remove::<CameraFit>();
                }
                let transform = aim(node.position, target);
                if let Some(mut camera) = world.get_mut::<Camera>(*entity) {
                    if camera.is_active != enabled {
                        camera.is_active = enabled;
                    }
                    if let Some(mut projection) = world.get_mut::<Projection>(*entity) {
                        set_camera_fov(&mut projection, fov);
                    }
                    world
                        .get_mut::<Transform>(*entity)
                        .unwrap()
                        .set_if_neq(transform);
                } else {
                    world.entity_mut(*entity).insert((
                        Camera3d::default(),
                        Camera {
                            is_active: enabled,
                            ..default()
                        },
                        Projection::Perspective(PerspectiveProjection { fov, ..default() }),
                        Tonemapping::Reinhard,
                        transform,
                    ));
                    crate::graphics::configure_camera(world, *entity);
                }
            }
            NodeValue::Sound(ref settings) => {
                let mut entity = world.entity_mut(*entity);
                entity.insert(Transform::from_translation(node.position));
                #[cfg(any(test, target_arch = "wasm32"))]
                entity.insert(audio::Emitter::new(node.scene, settings.clone()));
                #[cfg(not(any(test, target_arch = "wasm32")))]
                let _ = settings;
            }
            NodeValue::Mesh {
                ref model,
                ref animation,
                color,
                transform,
                render_range,
                motion,
                ..
            } => {
                super::motion::set(world, *entity, motion, transform);
                models::update_child(
                    world,
                    &mut registry.meshes,
                    *entity,
                    parent,
                    model,
                    transform,
                    color,
                );
                super::distance::set(world, *entity, render_range);
                models::set_animation(world, *entity, animation.as_ref());
            }
        }
    }
}

fn environment(layout: &[SceneNode], active: SceneId) -> Option<&NodeValue> {
    layout
        .iter()
        .find(|node| {
            node.placed
                && node.scene == active
                && matches!(node.value, NodeValue::Environment { .. })
        })
        .map(|node| &node.value)
}

fn sunlight(hours: f32) -> (Quat, f32) {
    let angle = (hours - 12.) * std::f32::consts::TAU / 24.;
    let (east, height) = angle.sin_cos();
    let (tilt, vertical) = 12_f32.to_radians().sin_cos();
    let ray = Vec3::new(east, -height * vertical, -height * tilt);
    let rotation = Transform::IDENTITY.looking_to(ray, Vec3::Y).rotation;
    (rotation, height.max(0.).sqrt())
}

pub(super) fn refresh_lighting(world: &mut World, registry: &SceneRegistry) {
    apply_lighting(world, environment(&registry.node_layout, registry.active));
}

fn apply_lighting(world: &mut World, environment: Option<&NodeValue>) {
    let render_shadows = world
        .get_resource::<super::ShadowRendering>()
        .is_none_or(|quality| quality.0);
    let (mut ambient, intensity, shadows, time, distance) = match environment {
        Some(NodeValue::Environment {
            ambient_color: [r, g, b],
            ambient_brightness,
            sun_intensity,
            sun_shadows,
            sun_time,
            sun_shadow_distance,
            ..
        }) => (
            GlobalAmbientLight {
                color: Color::srgb(*r, *g, *b),
                brightness: *ambient_brightness,
                ..default()
            },
            *sun_intensity,
            *sun_shadows,
            *sun_time,
            *sun_shadow_distance,
        ),
        _ => (
            GlobalAmbientLight::default(),
            DEFAULT_SUN_INTENSITY,
            false,
            None,
            None,
        ),
    };
    let sun_pose = time.map(|time| {
        sunlight(
            world
                .get_resource::<crate::preview::SunTime>()
                .map_or(time, |time| time.0),
        )
    });
    let daylight = sun_pose.map_or(1., |(_, daylight)| daylight);
    ambient.brightness *= 0.16 + 0.84 * daylight;
    world.insert_resource(ambient);
    for (mut settings, mut sun, mut transform, mut cascades) in world
        .query::<(
            &mut DefaultLight,
            &mut DirectionalLight,
            &mut Transform,
            &mut CascadeShadowConfig,
        )>()
        .iter_mut(world)
    {
        let illuminance = intensity * daylight;
        let shadows = render_shadows && shadows && illuminance > 0.;
        let rotation = sun_pose.map_or(settings.rotation, |(rotation, _)| rotation);
        if sun.illuminance != illuminance {
            sun.illuminance = illuminance;
        }
        if sun.shadow_maps_enabled != shadows {
            sun.shadow_maps_enabled = shadows;
        }
        if transform.rotation != rotation {
            transform.rotation = rotation;
        }
        if settings.shadow_distance != distance {
            let mut config = CascadeShadowConfigBuilder::default();
            if let Some(distance) = distance {
                config.maximum_distance = distance;
                config.first_cascade_far_bound = config.first_cascade_far_bound.min(distance * 0.5);
            }
            *cascades = config.build();
            settings.shadow_distance = distance;
        }
    }
}

fn apply_environment(world: &mut World, environment: Option<&NodeValue>) {
    apply_lighting(world, environment);
    let fog = match environment {
        Some(NodeValue::Environment { fog, .. }) => *fog,
        _ => None,
    };
    let cameras = world
        .query_filtered::<(Entity, &Camera), (With<Camera3d>, Or<(With<DefaultCamera>, With<ManagedNode>)>)>()
        .iter(world)
        .map(|(id, camera)| (id, camera.is_active))
        .collect::<Vec<_>>();
    for (id, enabled) in cameras {
        let mut entity = world.entity_mut(id);
        let fog = fog.filter(|_| enabled);
        entity.get_mut::<Camera>().unwrap().clear_color = if let Some(([r, g, b], _)) = fog {
            ClearColorConfig::Custom(Color::srgb(r, g, b))
        } else {
            ClearColorConfig::Default
        };
        if let Some(([r, g, b], density)) = fog {
            entity.insert(DistanceFog {
                color: Color::srgb(r, g, b),
                falloff: FogFalloff::ExponentialSquared { density },
                ..default()
            });
        } else {
            entity.remove::<DistanceFog>();
        }
    }
}
