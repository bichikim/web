use std::{
    cell::{Cell, RefCell},
    rc::Rc,
    sync::Arc,
};

use bevy::{
    asset::RenderAssetUsages, ecs::world::CommandQueue, light::NotShadowCaster,
    mesh::PrimitiveTopology, prelude::*,
};

use crate::script::{BlockDefinition, BlockPlacement, GridCell};

#[derive(Resource, Clone, Copy)]
pub struct Settings {
    pub grid: bool,
    pub occupancy: bool,
    pub guides: bool,
    pub models: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            grid: true,
            occupancy: true,
            guides: true,
            models: true,
        }
    }
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub enum Layer {
    Grid,
    Occupancy,
    Guide,
    Model,
}

impl Settings {
    fn visibility(self, layer: Layer) -> Visibility {
        let shown = match layer {
            Layer::Grid => self.grid,
            Layer::Occupancy => self.occupancy,
            Layer::Guide => self.guides,
            Layer::Model => self.models,
        };
        if shown {
            Visibility::Inherited
        } else {
            Visibility::Hidden
        }
    }
}

#[derive(Component)]
struct BlockOverlays {
    definition: Arc<BlockDefinition>,
    occupancy: Option<Handle<Mesh>>,
    guide: Option<Handle<Mesh>>,
}

// Hidden block overlays are generated the first time the player enables them.
#[derive(Clone, Default)]
pub struct Requests {
    pub commands: Rc<RefCell<CommandQueue>>,
    pub click_pair: Rc<Cell<bool>>,
    pub click_once: Rc<Cell<bool>>,
    pub sun_time: Rc<Cell<Option<f32>>>,
}

#[derive(Resource)]
pub(crate) struct SunTime(pub f32);

pub fn apply_requests(world: &mut World) {
    let requests = world.non_send::<Requests>().clone();
    let mut queue = std::mem::take(&mut *requests.commands.borrow_mut());
    queue.apply(world);
    if let Some(hours) = requests.sun_time.take() {
        crate::scene::set_preview_sun_time(world, hours);
    }
    let pair = requests.click_pair.replace(false);
    let single = requests.click_once.replace(false);
    let count = if pair { 2 } else { u8::from(single) };
    if count > 0
        && let Err(error) = crate::scene::preview_clicks(world, count)
    {
        crate::report_error(&error);
    }
}

pub fn set_settings(world: &mut World, settings: Settings) {
    let previous = world.get_resource::<Settings>().copied();
    world.insert_resource(settings);
    let occupancy_enabled = settings.occupancy && previous.is_none_or(|value| !value.occupancy);
    let guides_enabled = settings.guides && previous.is_none_or(|value| !value.guides);
    if occupancy_enabled || guides_enabled {
        let owners = world
            .query::<(Entity, &BlockOverlays)>()
            .iter(world)
            .filter(|(_, overlays)| {
                (occupancy_enabled && overlays.occupancy.is_none())
                    || (guides_enabled && overlays.guide.is_none())
            })
            .map(|(owner, _)| owner)
            .collect::<Vec<_>>();
        for owner in owners {
            prepare_block_overlays(world, owner);
        }
    }
    for (layer, mut visible) in world.query::<(&Layer, &mut Visibility)>().iter_mut(world) {
        visible.set_if_neq(settings.visibility(*layer));
    }
}

pub fn visibility(world: &World, layer: Layer) -> Visibility {
    world
        .get_resource::<Settings>()
        .map(|settings| settings.visibility(layer))
        .unwrap_or(Visibility::Inherited)
}

fn line_mesh(points: Vec<Vec3>) -> Mesh {
    let length = points.len();
    Mesh::new(PrimitiveTopology::LineList, RenderAssetUsages::default())
        .with_inserted_attribute(
            Mesh::ATTRIBUTE_POSITION,
            points
                .into_iter()
                .map(|point| point.to_array())
                .collect::<Vec<_>>(),
        )
        .with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, vec![[0.0, 1.0, 0.0]; length])
        .with_inserted_attribute(Mesh::ATTRIBUTE_UV_0, vec![[0.0, 0.0]; length])
}

fn guide_mesh(points: Vec<Vec3>) -> Mesh {
    points
        .chunks_exact(2)
        .filter_map(|segment| {
            let delta = segment[1] - segment[0];
            let length = delta.length();
            (length > f32::EPSILON).then(|| {
                Mesh::from(Cuboid::new(0.025, length, 0.025)).transformed_by(Transform {
                    translation: (segment[0] + segment[1]) * 0.5,
                    rotation: Quat::from_rotation_arc(Vec3::Y, delta / length),
                    ..default()
                })
            })
        })
        .reduce(|mut mesh, segment| {
            mesh.merge(&segment)
                .expect("guide segments share the same cuboid mesh format");
            mesh
        })
        .expect("guide markers always contain nonzero segments")
}

fn spawn_overlay(
    world: &mut World,
    parent: Option<Entity>,
    layer: Layer,
    color: Color,
    points: Vec<Vec3>,
) -> Handle<Mesh> {
    let geometry = if layer == Layer::Guide {
        guide_mesh(points)
    } else {
        line_mesh(points)
    };
    let mesh = world.resource_mut::<Assets<Mesh>>().add(geometry);
    let material = world
        .resource_mut::<Assets<StandardMaterial>>()
        .add(StandardMaterial {
            base_color: color,
            unlit: true,
            ..default()
        });
    let visible = visibility(world, layer);
    let mut entity = world.spawn((
        layer,
        Mesh3d(mesh.clone()),
        MeshMaterial3d(material),
        Transform::default(),
        visible,
        Pickable::IGNORE,
        NotShadowCaster,
    ));
    if let Some(parent) = parent {
        entity.insert(ChildOf(parent));
    }
    mesh
}

fn cell_edges(origin: Vec3) -> impl Iterator<Item = Vec3> {
    [Vec3::X, Vec3::Y, Vec3::Z]
        .into_iter()
        .flat_map(move |axis| {
            let (u, v) = if axis == Vec3::X {
                (Vec3::Y, Vec3::Z)
            } else if axis == Vec3::Y {
                (Vec3::X, Vec3::Z)
            } else {
                (Vec3::X, Vec3::Y)
            };
            [Vec3::ZERO, u, v, u + v]
                .into_iter()
                .flat_map(move |corner| [origin + corner, origin + corner + axis])
        })
}

fn marker(center: Vec3, radius: f32) -> impl Iterator<Item = Vec3> {
    [Vec3::X, Vec3::Y, Vec3::Z]
        .into_iter()
        .flat_map(move |axis| [center - axis * radius, center + axis * radius])
}

pub fn spawn_grid(world: &mut World, center: Vec3, parent: Option<Entity>) {
    if !world.contains_resource::<Settings>() {
        return;
    }
    let origin = Vec3::new(center.x.floor(), 0.0, center.z.floor());
    let points = (-5..=5)
        .flat_map(|index| {
            let offset = index as f32;
            [
                origin + Vec3::new(offset, 0.0, -5.0),
                origin + Vec3::new(offset, 0.0, 5.0),
                origin + Vec3::new(-5.0, 0.0, offset),
                origin + Vec3::new(5.0, 0.0, offset),
            ]
        })
        .collect();
    spawn_overlay(
        world,
        parent,
        Layer::Grid,
        Color::srgb(0.34, 0.39, 0.46),
        points,
    );
}

pub fn spawn_block(world: &mut World, owner: Entity, block: &BlockPlacement) {
    if !world.contains_resource::<Settings>() {
        return;
    }
    world.entity_mut(owner).insert(BlockOverlays {
        definition: block.definition.clone(),
        occupancy: None,
        guide: None,
    });
    prepare_block_overlays(world, owner);
}

fn prepare_block_overlays(world: &mut World, owner: Entity) {
    let settings = *world.resource::<Settings>();
    let overlays = world.get::<BlockOverlays>(owner).unwrap();
    let occupancy = settings.occupancy && overlays.occupancy.is_none();
    let guide = settings.guides && overlays.guide.is_none();
    if !occupancy && !guide {
        return;
    }
    let definition = overlays.definition.clone();
    if occupancy {
        let mesh = spawn_overlay(
            world,
            Some(owner),
            Layer::Occupancy,
            Color::srgb(1.0, 0.76, 0.18),
            occupancy_edges(&definition.occupied_cells),
        );
        world.get_mut::<BlockOverlays>(owner).unwrap().occupancy = Some(mesh);
    }
    if guide {
        let mesh = spawn_overlay(
            world,
            Some(owner),
            Layer::Guide,
            Color::srgb(0.2, 1.0, 0.94),
            model_guides(definition.model_offset),
        );
        world.get_mut::<BlockOverlays>(owner).unwrap().guide = Some(mesh);
    }
}

fn model_guides(offset: Vec3) -> Vec<Vec3> {
    [Vec3::ZERO, offset]
        .into_iter()
        .chain(marker(Vec3::ZERO, 0.16))
        .chain(marker(offset, 0.10))
        .collect()
}
fn occupancy_edges(cells: &[GridCell]) -> Vec<Vec3> {
    cells
        .iter()
        .flat_map(|cell| cell_edges(cell.position()))
        .collect()
}

pub fn update_model_overlays(
    world: &mut World,
    owner: Entity,
    definition: &Arc<BlockDefinition>,
    occupied_cells_changed: bool,
) {
    let Some(mut overlays) = world.get_mut::<BlockOverlays>(owner) else {
        return;
    };
    let guide = overlays
        .guide
        .clone()
        .filter(|_| overlays.definition.model_offset != definition.model_offset);
    let occupancy = overlays
        .occupancy
        .clone()
        .filter(|_| occupied_cells_changed);
    overlays.definition = definition.clone();
    let mut meshes = world.resource_mut::<Assets<Mesh>>();
    if let Some(mut mesh) = guide.and_then(|handle| meshes.get_mut(&handle)) {
        *mesh = guide_mesh(model_guides(definition.model_offset));
    }
    if let Some(mut mesh) = occupancy.and_then(|handle| meshes.get_mut(&handle)) {
        *mesh = line_mesh(occupancy_edges(&definition.occupied_cells));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::script::GameScript;

    fn world() -> World {
        let mut world = World::new();
        world.insert_resource(Assets::<Mesh>::default());
        world.insert_resource(Assets::<StandardMaterial>::default());
        world
    }

    #[test]
    fn preview_is_opt_in_and_uses_one_wire_cube_per_occupied_cell() {
        let mut script = GameScript::new(include_str!("../assets/block.luau").into()).unwrap();
        let block = script
            .spawn()
            .unwrap()
            .into_iter()
            .find(|block| block.definition.occupied_cells.len() == 2)
            .unwrap();
        let mut world = world();
        let owner = world.spawn(Transform::default()).id();
        spawn_block(&mut world, owner, &block);
        assert_eq!(world.query::<&Layer>().iter(&world).count(), 0);
        world.init_resource::<Settings>();
        spawn_grid(&mut world, Vec3::ZERO, None);
        spawn_block(&mut world, owner, &block);
        let layers = world
            .query::<(&Layer, &Mesh3d, &Pickable)>()
            .iter(&world)
            .map(|(layer, mesh, pick)| {
                (
                    *layer,
                    mesh.0.clone(),
                    pick.is_hoverable,
                    pick.should_block_lower,
                )
            })
            .collect::<Vec<_>>();
        assert_eq!(layers.len(), 3);
        assert!(layers.iter().all(|item| !item.2 && !item.3));
        let occupancy = &layers
            .iter()
            .find(|item| item.0 == Layer::Occupancy)
            .unwrap()
            .1;
        let meshes = world.resource::<Assets<Mesh>>();
        let positions = meshes
            .get(occupancy)
            .unwrap()
            .attribute(Mesh::ATTRIBUTE_POSITION)
            .unwrap()
            .as_float3()
            .unwrap();
        assert_eq!(positions.len(), 2 * 12 * 2);
        assert!(positions.iter().all(|point| (0.0..=1.0).contains(&point[0])
            && (0.0..=2.0).contains(&point[1])
            && (0.0..=1.0).contains(&point[2])));
    }

    #[test]
    fn visibility_changes_are_queued_and_new_blocks_inherit_them() {
        let mut world = world();
        world.init_resource::<Settings>();
        let queue = Rc::new(RefCell::new(CommandQueue::default()));
        world.insert_non_send(Requests {
            commands: queue.clone(),
            ..default()
        });
        let entity = world.spawn((Layer::Model, Visibility::Inherited)).id();
        queue.borrow_mut().push(|world: &mut World| {
            set_settings(
                world,
                Settings {
                    models: false,
                    occupancy: false,
                    ..default()
                },
            )
        });
        assert_eq!(
            *world.get::<Visibility>(entity).unwrap(),
            Visibility::Inherited
        );
        apply_requests(&mut world);
        assert_eq!(
            *world.get::<Visibility>(entity).unwrap(),
            Visibility::Hidden
        );
        assert_eq!(visibility(&world, Layer::Occupancy), Visibility::Hidden);
        assert_eq!(visibility(&world, Layer::Guide), Visibility::Inherited);
        let mut script = GameScript::new(include_str!("../assets/block.luau").into()).unwrap();
        let block = script.spawn().unwrap().remove(0);
        let owner = world.spawn(Transform::default()).id();
        spawn_block(&mut world, owner, &block);
        assert!(world.query::<(&Layer, &Visibility)>().iter(&world).all(|(layer,visible)| *visible == world.resource::<Settings>().visibility(*layer)));
    }

    #[test]
    fn hidden_geometry_is_created_from_the_latest_block_only_when_enabled() {
        let mut world = world();
        world.insert_resource(Settings {
            occupancy: false,
            guides: false,
            ..default()
        });
        let mut script = GameScript::new(include_str!("../assets/block.luau").into()).unwrap();
        let block = script.spawn().unwrap().remove(0);
        let owner = world.spawn(Transform::default()).id();
        spawn_block(&mut world, owner, &block);
        assert!(world.resource::<Assets<Mesh>>().is_empty());

        let mut definition = block.definition.clone();
        Arc::make_mut(&mut definition).occupied_cells =
            vec![GridCell { x: 0, y: 0, z: 0 }, GridCell { x: 1, y: 0, z: 0 }];
        update_model_overlays(&mut world, owner, &definition, true);
        assert!(world.resource::<Assets<Mesh>>().is_empty());
        set_settings(&mut world, Settings::default());
        let occupancy = world
            .get::<BlockOverlays>(owner)
            .unwrap()
            .occupancy
            .as_ref()
            .unwrap();
        let meshes = world.resource::<Assets<Mesh>>();
        assert_eq!(meshes.len(), 2);
        assert_eq!(meshes.get(occupancy).unwrap().count_vertices(), 2 * 24);
    }
}
