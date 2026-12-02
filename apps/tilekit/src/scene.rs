#[cfg(any(test, target_arch = "wasm32"))]
#[path = "scene/audio.rs"]
pub(crate) mod audio;
#[path = "scene/diagnostics.rs"]
mod diagnostics;
#[path = "scene/distance.rs"]
mod distance;
#[path = "scene/groups.rs"]
mod groups;
#[path = "scene/layout.rs"]
mod layout;
#[path = "scene/models.rs"]
mod models;
#[path = "scene/motion.rs"]
mod motion;
#[path = "scene/nodes.rs"]
mod nodes;
#[cfg(target_arch = "wasm32")]
#[path = "scene/properties.rs"]
mod properties;
pub(crate) use diagnostics::preview_clicks;
pub(crate) use distance::install as install_render_ranges;
use layout::apply_changes;
#[cfg(target_arch = "wasm32")]
pub(crate) use models::{import_failed, preload_layout};
pub(crate) use models::{install_initial_models, register_imported_types};
pub(crate) use nodes::install_camera_fit;

use std::collections::BTreeMap;

use bevy::{
    core_pipeline::tonemapping::Tonemapping,
    ecs::system::SystemParam,
    picking::{
        backend::ray::{RayId, RayMap},
        mesh_picking::ray_cast::{MeshRayCast, MeshRayCastSettings},
    },
    prelude::*,
};

use crate::{
    report_error,
    script::{
        ClickInput, ClickQueries, NodeChanges, RayHit, ScriptHandle, SurfaceHit, WorldChanges,
    },
};

#[derive(Resource)]
pub struct InitialWorld(pub WorldChanges);

#[derive(Resource, Default)]
struct SceneRegistry {
    scenes: BTreeMap<crate::script::SceneId, Entity>,
    targets: BTreeMap<crate::script::SceneId, Vec3>,
    active: crate::script::SceneId,
    blocks: BTreeMap<String, Entity>,
    meshes: BTreeMap<usize, Handle<Mesh>>,
    nodes: BTreeMap<u64, Entity>,
    mesh_groups: groups::MeshGroups,
    node_layout: Vec<crate::script::SceneNode>,
}

#[derive(Component)]
struct SceneRoot;

#[derive(Component)]
struct Block {
    id: String,
    scene: crate::script::SceneId,
    material: Handle<StandardMaterial>,
}

#[derive(Component)]
struct Visual {
    owner: Entity,
}

#[derive(Component)]
struct PrimaryVisual;

fn camera_transform(target: Vec3) -> Transform {
    Transform::from_translation(target + Vec3::new(4.0, 3.0, 6.0)).looking_at(target, Vec3::Y)
}

pub fn setup(world: &mut World) {
    let InitialWorld(changes) = world.remove_resource::<InitialWorld>().unwrap();
    world.init_resource::<SceneRegistry>();
    if let Err(error) = apply_changes(world, changes) {
        report_error(&error);
    }
    let registry = world.resource::<SceneRegistry>();
    let target = registry
        .targets
        .get(&registry.active)
        .copied()
        .unwrap_or(Vec3::ZERO);
    let sun_transform = Transform::from_xyz(4.0, 6.0, 3.0).looking_at(target, Vec3::Y);
    world.spawn((
        nodes::DefaultLight::new(sun_transform.rotation),
        DirectionalLight {
            illuminance: crate::script::DEFAULT_SUN_INTENSITY,
            ..default()
        },
        sun_transform,
    ));
    let camera = world
        .spawn((
            nodes::DefaultCamera,
            Camera3d::default(),
            Tonemapping::Reinhard,
            camera_transform(target),
        ))
        .id();
    crate::graphics::configure_camera(world, camera);
    world.resource_scope(|world, mut registry: Mut<SceneRegistry>| {
        let active = registry.active;
        nodes::apply(world, &mut registry, NodeChanges::Unchanged, active, true);
    });
}

pub(crate) fn set_preview_sun_time(world: &mut World, hours: f32) {
    world.insert_resource(crate::preview::SunTime(hours));
    world.resource_scope(|world, registry: Mut<SceneRegistry>| {
        nodes::refresh_lighting(world, &registry);
    });
}

#[derive(Resource)]
struct ShadowRendering(bool);

pub(crate) fn set_shadows(world: &mut World, enabled: bool) {
    world.insert_resource(ShadowRendering(enabled));
    world.resource_scope(|world, mut registry: Mut<SceneRegistry>| {
        let active = registry.active;
        nodes::apply(world, &mut registry, NodeChanges::Unchanged, active, true);
    });
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn replace_preview_world(world: &mut World, changes: WorldChanges) {
    let previous = world
        .query_filtered::<Entity, Or<(
            With<SceneRoot>,
            With<nodes::DefaultCamera>,
            With<nodes::DefaultLight>,
        )>>()
        .iter(world)
        .collect::<Vec<_>>();
    for entity in previous {
        world.entity_mut(entity).despawn();
    }
    world.insert_resource(SceneRegistry::default());
    world.insert_resource(InitialWorld(changes));
    setup(world);
    models::track_initial_models(world);
}

#[derive(SystemParam)]
struct BlockTargets<'w, 's> {
    blocks: Query<'w, 's, (&'static Block, &'static GlobalTransform)>,
    visuals: Query<'w, 's, &'static Visual>,
    registry: Res<'w, SceneRegistry>,
}

fn click_block(
    mut event: On<Pointer<Click>>,
    script: NonSend<ScriptHandle>,
    targets: BlockTargets,
    rays: Res<RayMap>,
    mut raycast: MeshRayCast,
) {
    event.propagate(false);
    let Ok(visual) = targets.visuals.get(event.original_event_target()) else {
        return;
    };
    let Ok((block, _)) = targets.blocks.get(visual.owner) else {
        return;
    };
    if block.scene != targets.registry.active {
        return;
    }
    let mut script = script.borrow_mut();
    if !script.has_click_handler(&block.id) {
        return;
    }
    let input = ClickInput {
        target: block.id.clone(),
        button: event.button,
        screen_position: event.pointer_location.position,
        hit: Some(SurfaceHit {
            position: event.hit.position,
            normal: event.hit.normal,
            distance: event.hit.depth,
        }),
    };
    let ray_id = RayId::new(event.hit.camera, event.pointer_id);
    let mut local_position = |id: &str, point| {
        let (_, transform) = targets
            .blocks
            .iter()
            .find(|(block, _)| block.id == id)
            .ok_or_else(|| format!("좌표를 변환할 블록을 찾을 수 없습니다: {id}"))?;
        Ok(transform.affine().inverse().transform_point3(point))
    };
    let mut raycast_all = || {
        let ray = rays
            .map
            .get(&ray_id)
            .copied()
            .ok_or("클릭의 레이를 찾을 수 없습니다.")?;
        let filter = |entity| {
            targets
                .visuals
                .get(entity)
                .ok()
                .and_then(|visual| targets.blocks.get(visual.owner).ok())
                .is_some_and(|(block, _)| block.scene == targets.registry.active)
        };
        let settings = MeshRayCastSettings::default()
            .with_filter(&filter)
            .never_early_exit();
        let mut hit_blocks = std::collections::BTreeSet::new();
        Ok(raycast
            .cast_ray(ray, &settings)
            .iter()
            .filter_map(|(entity, hit)| {
                let visual = targets.visuals.get(*entity).ok()?;
                let (block, _) = targets.blocks.get(visual.owner).ok()?;
                if !hit_blocks.insert(block.id.as_str()) {
                    return None;
                }
                Some(RayHit {
                    target: block.id.clone(),
                    hit: SurfaceHit {
                        position: Some(hit.point),
                        normal: Some(hit.normal),
                        distance: hit.distance,
                    },
                })
            })
            .collect())
    };
    if let Err(error) = script.dispatch_click(
        input,
        ClickQueries {
            local_position: &mut local_position,
            raycast_all: &mut raycast_all,
        },
    ) {
        report_error(&error);
    }
}

pub fn flush_script(world: &mut World) {
    let script = world.non_send::<ScriptHandle>().clone();
    if !script.borrow().has_pending_frame() {
        return;
    }
    let result = script.borrow_mut().flush_frame();
    match result {
        Ok(changes) => {
            if let Err(error) = apply_changes(world, changes) {
                report_error(&error);
            }
        }
        Err(error) => report_error(&error),
    }
}

#[path = "scene/animation.rs"]
mod animation;
#[path = "scene/readiness.rs"]
mod readiness;
pub(crate) fn install_scene_readiness(app: &mut App) {
    app.add_systems(
        SpawnScene,
        readiness::settle.after(bevy::app::SceneSpawnerSystems::WorldInstanceSpawn),
    );
}
#[cfg(test)]
#[path = "scene/tests.rs"]
mod tests;
pub(crate) use animation::install as install_animation;
