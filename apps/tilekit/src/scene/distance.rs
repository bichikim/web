use super::*;
use crate::{preview, script::RenderRange};
use bevy::{camera::visibility::VisibilitySystems, transform::TransformSystems};

#[derive(Component, Clone, Copy, PartialEq)]
struct DistanceBand {
    min_squared: f32,
    max_squared: f32,
}

pub(crate) fn install(app: &mut App) {
    app.add_systems(
        PostUpdate,
        apply
            .after(TransformSystems::Propagate)
            .before(VisibilitySystems::VisibilityPropagate),
    );
}

pub(super) fn set(world: &mut World, entity: Entity, range: Option<RenderRange>) {
    let current = world.get::<DistanceBand>(entity).copied();
    let next = range.map(|range| DistanceBand {
        min_squared: range.min * range.min,
        max_squared: range.max * range.max,
    });
    if current == next {
        return;
    }
    if let Some(next) = next {
        world.entity_mut(entity).insert(next);
    } else {
        let visibility = preview::visibility(world, preview::Layer::Model);
        world.entity_mut(entity).remove::<DistanceBand>();
        world
            .get_mut::<Visibility>(entity)
            .unwrap()
            .set_if_neq(visibility);
    }
}

fn apply(
    cameras: Query<(&Camera, &GlobalTransform), With<Camera3d>>,
    owners: Query<&GlobalTransform, With<Block>>,
    layers: Option<Res<preview::Settings>>,
    mut visuals: Query<(&Visual, &DistanceBand, &mut Visibility)>,
) {
    if visuals.is_empty() {
        return;
    }
    let models_enabled = layers.as_ref().is_none_or(|settings| settings.models);
    for (visual, band, mut visibility) in &mut visuals {
        // Every limb and LOD of the same block switches at the same distance.
        let visible = models_enabled
            && owners.get(visual.owner).is_ok_and(|owner| {
                cameras.iter().any(|(camera, transform)| {
                    let distance = owner
                        .translation()
                        .distance_squared(transform.translation());
                    camera.is_active && distance >= band.min_squared && distance < band.max_squared
                })
            });
        visibility.set_if_neq(if visible {
            Visibility::Inherited
        } else {
            Visibility::Hidden
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_lods_together_and_keeps_the_owner_outside_the_render_distance() {
        let mut app = App::new();
        install(&mut app);
        let world = app.world_mut();
        let owner = world
            .spawn((
                Block {
                    id: "test".into(),
                    scene: crate::script::SceneId::DEFAULT,
                    material: Handle::default(),
                },
                GlobalTransform::IDENTITY,
            ))
            .id();
        let near = world.spawn((Visual { owner }, Visibility::Inherited)).id();
        let middle = world.spawn((Visual { owner }, Visibility::Inherited)).id();
        let far = world.spawn((Visual { owner }, Visibility::Inherited)).id();
        set(world, near, Some(RenderRange { min: 0., max: 19. }));
        set(world, middle, Some(RenderRange { min: 19., max: 30. }));
        set(world, far, Some(RenderRange { min: 30., max: 48. }));
        let camera = world
            .spawn((Camera3d::default(), GlobalTransform::from_xyz(0., 0., 16.)))
            .id();
        let assert_visibility = |app: &App, selected| {
            let world = app.world();
            for variant in [near, middle, far] {
                assert_eq!(
                    *world.get::<Visibility>(variant).unwrap(),
                    if Some(variant) == selected {
                        Visibility::Inherited
                    } else {
                        Visibility::Hidden
                    },
                );
            }
            assert!(world.get::<Block>(owner).is_some());
        };

        for (distance, selected) in [
            (16., Some(near)),
            (19., Some(middle)),
            (30., Some(far)),
            (48., None),
            (29., Some(middle)),
        ] {
            app.world_mut()
                .entity_mut(camera)
                .insert(GlobalTransform::from_xyz(0., 0., distance));
            app.update();
            assert_visibility(&app, selected);
        }

        app.world_mut()
            .entity_mut(camera)
            .insert(GlobalTransform::from_xyz(0., 0., 48.));
        app.update();
        set(app.world_mut(), near, None);
        assert_visibility(&app, Some(near));
    }
}
