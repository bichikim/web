use super::*;
use crate::script::{MeshMotion, MeshMotionMode};
use bevy::{app::AnimationSystems, transform::TransformSystems};

#[derive(Default)]
pub(super) struct PoseClock(Option<f64>);

impl PoseClock {
    pub(super) fn due(&mut self, now: f64, distance_squared: f32, force: bool) -> bool {
        let interval = if distance_squared < 19. * 19. {
            0.
        } else if distance_squared < 30. * 30. {
            1. / 30.
        } else {
            1. / 12.
        };
        if force || self.0.is_none_or(|last| now + 0.0001 - last >= interval) {
            self.0 = Some(now);
            return true;
        }
        false
    }
}

pub(super) fn camera_distance_squared(
    point: Vec3,
    cameras: &Query<(&Camera, &GlobalTransform), With<Camera3d>>,
) -> f32 {
    cameras
        .iter()
        .filter(|(camera, _)| camera.is_active)
        .map(|(_, transform)| point.distance_squared(transform.translation()))
        .reduce(f32::min)
        .unwrap_or(0.)
}

#[derive(Component)]
pub(super) struct Motion {
    settings: MeshMotion,
    base: Transform,
    clock: PoseClock,
    transition: Option<Transition>,
}

struct Transition {
    start: Transform,
    since: f64,
    finished: bool,
}

pub(super) fn set(
    world: &mut World,
    entity: Entity,
    settings: Option<MeshMotion>,
    base: Transform,
) {
    if let Some(settings) = settings {
        let previous = world.get::<Motion>(entity);
        if previous.is_none_or(|motion| motion.settings != settings || motion.base != base) {
            let transition = (settings.mode == MeshMotionMode::Once).then(|| Transition {
                start: previous
                    .and_then(|_| world.get::<Transform>(entity).copied())
                    .unwrap_or(base),
                since: world
                    .get_resource::<Time>()
                    .map_or(0., Time::elapsed_secs_f64),
                finished: false,
            });
            world.entity_mut(entity).insert(Motion {
                settings,
                base,
                clock: PoseClock::default(),
                transition,
            });
        }
    } else if world.get::<Motion>(entity).is_some() {
        world.entity_mut(entity).remove::<Motion>();
    }
}

fn offset_pose(mut base: Transform, settings: MeshMotion, amount: f32) -> Transform {
    let angle = settings.rotation * amount;
    base.translation += settings.offset * amount;
    let rotation = Quat::from_euler(EulerRot::ZYX, angle.z, angle.y, angle.x);
    base.rotation = if settings.parent_space {
        rotation * base.rotation
    } else {
        base.rotation * rotation
    };
    base
}

pub(super) fn install(app: &mut App) {
    app.add_systems(
        PostUpdate,
        sample
            .after(AnimationSystems)
            .before(TransformSystems::Propagate),
    );
}

fn sample(
    time: Res<Time>,
    models: Option<Res<crate::preview::Settings>>,
    cameras: Query<(&Camera, &GlobalTransform), With<Camera3d>>,
    mut meshes: Query<(&mut Motion, &mut Transform, &GlobalTransform, &Visibility)>,
) {
    if models.is_some_and(|settings| !settings.models) {
        return;
    }
    let now = time.elapsed_secs_f64();
    for (mut motion, mut transform, global, visibility) in &mut meshes {
        if *visibility == Visibility::Hidden
            || motion
                .transition
                .as_ref()
                .is_some_and(|value| value.finished)
        {
            continue;
        }
        let settings = motion.settings;
        let distance = camera_distance_squared(global.translation(), &cameras);
        if motion.clock.due(now, distance, !settings.lod) {
            let base = motion.base;
            let pose = if let Some(transition) = &mut motion.transition {
                let elapsed =
                    ((now - transition.since) / f64::from(settings.period)).clamp(0., 1.) as f32;
                transition.finished = elapsed == 1.;
                let target = offset_pose(base, settings, 1.);
                let amount = elapsed * elapsed * (3. - 2. * elapsed);
                Transform {
                    translation: transition
                        .start
                        .translation
                        .lerp(target.translation, amount),
                    rotation: transition.start.rotation.slerp(target.rotation, amount),
                    scale: transition.start.scale.lerp(target.scale, amount),
                }
            } else {
                let phase =
                    (now / f64::from(settings.period) + f64::from(settings.phase)).fract() as f32;
                let angle = phase * std::f32::consts::TAU;
                let amount = match settings.mode {
                    MeshMotionMode::Repeat => phase,
                    MeshMotionMode::Pulse => 0.5 * (1. - angle.cos()),
                    MeshMotionMode::Sway | MeshMotionMode::Once => angle.sin(),
                };
                offset_pose(base, settings, amount)
            };
            transform.set_if_neq(pose);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn once_motion_holds_the_end_and_returns_from_the_current_pose() {
        let mut app = App::new();
        app.init_resource::<Time>().add_systems(Update, sample);
        let world = app.world_mut();
        let base = Transform::from_xyz(0.5, 0.11, 0.5);
        let entity = world.spawn((base, Visibility::Inherited)).id();
        let bend = MeshMotion {
            offset: Vec3::ZERO,
            rotation: Vec3::new(0.3, 0., 0.),
            parent_space: false,
            period: 0.2,
            phase: 0.,
            mode: MeshMotionMode::Once,
            lod: false,
        };
        set(world, entity, Some(bend), base);
        let advance = |app: &mut App, ms| {
            app.world_mut()
                .resource_mut::<Time>()
                .advance_by(Duration::from_millis(ms));
            app.update();
            let transform = app.world().get::<Transform>(entity).unwrap();
            assert_eq!(transform.translation, base.translation);
            transform.rotation.to_euler(EulerRot::ZYX).2
        };
        assert!((advance(&mut app, 100) - 0.15).abs() < 0.001);
        assert!((advance(&mut app, 100) - 0.3).abs() < 0.001);
        set(app.world_mut(), entity, Some(bend), base);
        assert!((advance(&mut app, 1_000) - 0.3).abs() < 0.001);

        let rise = MeshMotion {
            rotation: Vec3::ZERO,
            ..bend
        };
        set(app.world_mut(), entity, Some(rise), base);
        assert!((advance(&mut app, 0) - 0.3).abs() < 0.001);
        assert!((advance(&mut app, 100) - 0.15).abs() < 0.001);
        assert!(advance(&mut app, 100).abs() < 0.001);
    }

    #[test]
    fn parent_space_pulse_bends_differently_oriented_meshes_in_the_same_direction() {
        let mut app = App::new();
        app.init_resource::<Time>().add_systems(Update, sample);
        let setup = |world: &mut World, rotation| {
            let base = Transform::from_rotation(rotation);
            let entity = world.spawn((base, Visibility::Inherited)).id();
            set(
                world,
                entity,
                Some(MeshMotion {
                    offset: Vec3::ZERO,
                    rotation: Vec3::new(0.16, 0., -0.27),
                    parent_space: true,
                    period: 2.,
                    phase: 0.,
                    mode: MeshMotionMode::Pulse,
                    lod: false,
                }),
                base,
            );
            entity
        };
        let first = setup(app.world_mut(), Quat::IDENTITY);
        let second = setup(app.world_mut(), Quat::from_rotation_y(1.57));
        for _ in 0..4 {
            app.world_mut()
                .resource_mut::<Time>()
                .advance_by(Duration::from_millis(500));
            app.update();
            let up = |entity| *app.world().get::<Transform>(entity).unwrap().up();
            assert!(up(first).abs_diff_eq(up(second), 0.0001));
            assert!(up(first).x >= 0. && up(first).z >= 0.);
        }
    }

    #[test]
    fn distant_poses_sample_at_lower_rates_and_refresh_when_forced() {
        let count = |distance: f32| {
            let mut clock = PoseClock::default();
            (0..60)
                .filter(|frame| clock.due(f64::from(*frame) / 60., distance * distance, false))
                .count()
        };
        assert_eq!([count(10.), count(24.), count(40.)], [60, 30, 12]);
        let mut clock = PoseClock::default();
        assert!(clock.due(0., 40. * 40., false));
        assert!(!clock.due(0.01, 40. * 40., false));
        assert!(clock.due(0.02, 40. * 40., true));
    }
}
