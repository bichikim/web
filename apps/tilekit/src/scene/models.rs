use super::*;
use crate::script::{AnimationSpec, BlockVisual, ModelAsset, ModelGeometry, TerrainMesh};
use bevy::{
    asset::{RenderAssetUsages, UntypedAssetLoadFailedEvent},
    camera::{
        primitives::Aabb,
        visibility::{DynamicSkinnedMeshBounds, NoFrustumCulling},
    },
    ecs::lifecycle::Remove,
    gltf::{
        GltfAssetLabel, GltfExtras, GltfLoaderSettings, GltfMaterialExtras, GltfMaterialName,
        GltfMeshExtras, GltfMeshName, GltfSceneExtras, GltfSceneName,
    },
    mesh::{
        Indices, PrimitiveTopology,
        morph::{MeshMorphWeights, MorphWeights},
        skinning::SkinnedMesh,
    },
    transform::components::TransformTreeChanged,
    world_serialization::{WorldAsset, WorldAssetRoot, WorldInstanceReady, WorldInstanceSpawner},
};

pub(crate) fn register_imported_types(app: &mut App) {
    app.register_type::<Name>()
        .register_type::<ChildOf>()
        .register_type::<Children>()
        .register_type::<Transform>()
        .register_type::<GlobalTransform>()
        .register_type::<TransformTreeChanged>()
        .register_type::<Visibility>()
        .register_type::<InheritedVisibility>()
        .register_type::<ViewVisibility>()
        .register_type::<Mesh3d>()
        .register_type::<MeshMaterial3d<StandardMaterial>>()
        .register_type::<Aabb>()
        .register_type::<SkinnedMesh>()
        .register_type::<DynamicSkinnedMeshBounds>()
        .register_type::<NoFrustumCulling>()
        .register_type::<MeshMorphWeights>()
        .register_type::<MorphWeights>()
        .register_type::<GltfExtras>()
        .register_type::<GltfMeshExtras>()
        .register_type::<GltfMeshName>()
        .register_type::<GltfMaterialExtras>()
        .register_type::<GltfMaterialName>()
        .register_type::<GltfSceneExtras>()
        .register_type::<GltfSceneName>();
}

#[derive(Component)]
struct ImportedModel {
    path: std::sync::Arc<str>,
    root: Entity,
}

#[derive(Resource, Default)]
struct InitialModels(BTreeMap<Entity, InitialModel>);

struct InitialModel {
    scene: AssetId<WorldAsset>,
    instantiated: bool,
}

pub(crate) fn install_initial_models(app: &mut App) {
    app.init_resource::<InitialModels>()
        .add_systems(Startup, track_initial_models.after(super::setup))
        .add_systems(Update, settle_initial_loads.before(crate::input::dispatch))
        .add_systems(Update, crate::input::dispatch.run_if(initial_models_ready))
        .add_observer(initial_instance_ready)
        .add_observer(initial_root_removed);
}

pub(super) fn track_initial_models(world: &mut World) {
    let imports = world
        .query::<(Entity, &WorldAssetRoot)>()
        .iter(world)
        .map(|(entity, root)| {
            let scene = root.0.id();
            (
                entity,
                InitialModel {
                    scene,
                    instantiated: false,
                },
            )
        })
        .collect();
    world.resource_mut::<InitialModels>().0 = imports;
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn preload_layout(world: &World, changes: &WorldChanges) -> Vec<Handle<WorldAsset>> {
    let models = changes
        .spawns
        .iter()
        .filter_map(|block| block.definition.model.as_deref());
    let meshes = changes
        .nodes
        .iter()
        .flatten()
        .filter_map(|node| match &node.value {
            crate::script::NodeValue::Mesh { model, .. } if node.placed => Some(model.as_ref()),
            _ => None,
        });
    let paths = models
        .chain(meshes)
        .filter_map(|model| match &model.geometry {
            ModelGeometry::Gltf(path) => Some(path.as_ref()),
            _ => None,
        })
        .collect::<std::collections::BTreeSet<_>>();
    let server = world.resource::<AssetServer>();
    paths
        .into_iter()
        .map(|path| {
            server
                .load_builder()
                .with_settings(imported_settings)
                .load(GltfAssetLabel::Scene(0).from_asset(path.to_owned()))
        })
        .collect()
}

fn initial_models_ready(pending: Res<InitialModels>) -> bool {
    pending.0.is_empty()
}

fn initial_instance_ready(
    event: On<WorldInstanceReady>,
    mut pending: ResMut<InitialModels>,
    assets: Res<AssetServer>,
) {
    if let Some(model) = pending.0.get_mut(&event.entity) {
        if assets.is_loaded_with_dependencies(model.scene) || import_failed(&assets, model.scene) {
            pending.0.remove(&event.entity);
        } else {
            model.instantiated = true;
        }
    }
}

fn initial_root_removed(event: On<Remove, WorldAssetRoot>, mut pending: ResMut<InitialModels>) {
    pending.0.remove(&event.entity);
}

fn settle_initial_loads(
    mut loaded: MessageReader<AssetEvent<WorldAsset>>,
    mut failed: MessageReader<UntypedAssetLoadFailedEvent>,
    mut pending: ResMut<InitialModels>,
    assets: Res<AssetServer>,
) {
    if pending.0.is_empty() {
        return;
    }
    for event in loaded.read() {
        if let AssetEvent::LoadedWithDependencies { id } = event {
            pending
                .0
                .retain(|_, model| !model.instantiated || model.scene != *id);
        }
    }
    if !failed.is_empty() {
        failed.clear();
        pending
            .0
            .retain(|_, model| !import_failed(&assets, model.scene));
    }
}

pub(crate) fn import_failed(assets: &AssetServer, scene: AssetId<WorldAsset>) -> bool {
    assets
        .get_load_states(scene)
        .is_some_and(|(load, _, dependencies)| load.is_failed() || dependencies.is_failed())
}

fn mesh_handle(
    world: &mut World,
    meshes: &mut BTreeMap<usize, Handle<Mesh>>,
    model: &ModelAsset,
) -> Handle<Mesh> {
    meshes
        .entry(model.id)
        .or_insert_with(|| {
            let mesh = match model.geometry {
                ModelGeometry::Box(size) => Mesh::from(Cuboid::from_size(size)),
                ModelGeometry::Sphere(radius) => Mesh::from(Sphere::new(radius)),
                ModelGeometry::Gltf(_) | ModelGeometry::Terrain(_) => {
                    unreachable!("non-primitive model")
                }
            };
            world.resource_mut::<Assets<Mesh>>().add(mesh)
        })
        .clone()
}

#[derive(Component)]
struct TerrainVisual(usize);

fn terrain_mesh(terrain: &TerrainMesh) -> Mesh {
    let vertices = terrain.quads.len() * 4;
    let mut positions = Vec::with_capacity(vertices);
    let mut normals = Vec::with_capacity(vertices);
    let mut colors = Vec::with_capacity(vertices);
    let mut indices = Vec::with_capacity(terrain.quads.len() * 6);
    for quad in &terrain.quads {
        let base = positions.len() as u32;
        let [r, g, b] = quad.color;
        let color = Color::srgb(r, g, b).to_linear().to_f32_array();
        positions.extend(quad.corners);
        normals.extend([quad.normal; 4]);
        colors.extend([color; 4]);
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3]);
    }
    Mesh::new(
        PrimitiveTopology::TriangleList,
        RenderAssetUsages::default(),
    )
    .with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, positions)
    .with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, normals)
    .with_inserted_attribute(Mesh::ATTRIBUTE_COLOR, colors)
    .with_inserted_indices(Indices::U32(indices))
}

pub(super) fn material(world: &mut World, [r, g, b]: [f32; 3]) -> Handle<StandardMaterial> {
    world
        .resource_mut::<Assets<StandardMaterial>>()
        .add(StandardMaterial {
            base_color: Color::srgb(r, g, b),
            perceptual_roughness: 0.7,
            ..default()
        })
}

fn attach_visual(world: &mut World, visual: Entity, owner: Entity, transform: Transform) {
    let visible = crate::preview::visibility(world, crate::preview::Layer::Model);
    world
        .entity_mut(visual)
        .insert((
            Visual { owner },
            transform,
            crate::preview::Layer::Model,
            visible,
        ))
        .observe(click_block);
}

fn imported_meshes_ready(
    event: On<WorldInstanceReady>,
    spawner: Res<WorldInstanceSpawner>,
    meshes: Query<(), With<Mesh3d>>,
    parents: Query<&ChildOf>,
    visuals: Query<&Visual>,
    mut commands: Commands,
) {
    let Some(owner) = parents
        .get(event.entity)
        .ok()
        .and_then(|parent| visuals.get(parent.parent()).ok())
        .map(|visual| visual.owner)
    else {
        return;
    };
    for entity in spawner
        .iter_instance_entities(event.instance_id)
        .filter(|entity| meshes.contains(*entity))
    {
        commands.entity(entity).insert(Visual { owner });
    }
}

pub(super) fn spawn_primary(
    world: &mut World,
    meshes: &mut BTreeMap<usize, Handle<Mesh>>,
    owner: Entity,
    model: &ModelAsset,
    material: Handle<StandardMaterial>,
    transform: Transform,
) -> Entity {
    let visual = world.spawn((PrimaryVisual, ChildOf(owner))).id();
    attach_visual(world, visual, owner, transform);
    update_geometry(world, meshes, visual, model, Some(&material), transform);
    visual
}

pub(super) fn set_animation(world: &mut World, entity: Entity, request: Option<&AnimationSpec>) {
    if let Some(root) = world.get::<ImportedModel>(entity).map(|model| model.root) {
        animation::request(world, root, request);
    }
}

fn imported_settings(settings: &mut GltfLoaderSettings) {
    settings.load_cameras = false;
    settings.load_lights = false;
}

fn update_geometry(
    world: &mut World,
    meshes: &mut BTreeMap<usize, Handle<Mesh>>,
    entity: Entity,
    model: &ModelAsset,
    material: Option<&Handle<StandardMaterial>>,
    transform: Transform,
) {
    if world.get::<super::motion::Motion>(entity).is_none() {
        world
            .get_mut::<Transform>(entity)
            .unwrap()
            .set_if_neq(transform);
    }
    let imported = world.get::<ImportedModel>(entity);
    if let ModelGeometry::Gltf(path) = &model.geometry
        && imported.is_some_and(|current| current.path == *path)
    {
        return;
    }
    if let Some(previous) = imported.map(|current| current.root) {
        world.entity_mut(previous).despawn();
        world.entity_mut(entity).remove::<ImportedModel>();
    }
    if let ModelGeometry::Terrain(ref terrain) = model.geometry {
        // An entity owns the generated mesh, so despawning a chunk also releases its handle.
        if world
            .get::<TerrainVisual>(entity)
            .is_none_or(|visual| visual.0 != model.id)
        {
            let mesh = world
                .resource_mut::<Assets<Mesh>>()
                .add(terrain_mesh(terrain));
            world.entity_mut(entity).insert((
                TerrainVisual(model.id),
                Mesh3d(mesh),
                MeshMaterial3d(material.unwrap().clone()),
            ));
        }
        return;
    }
    if world.get::<TerrainVisual>(entity).is_some() {
        world.entity_mut(entity).remove::<TerrainVisual>();
    }
    if let ModelGeometry::Gltf(path) = &model.geometry {
        world
            .entity_mut(entity)
            .remove::<(Mesh3d, MeshMaterial3d<StandardMaterial>)>();
        let asset_server = world.resource::<AssetServer>();
        let asset = asset_server
            .load_builder()
            .with_settings(imported_settings)
            .load(path.to_string());
        let scene = asset_server
            .load_builder()
            .with_settings(imported_settings)
            .load(GltfAssetLabel::Scene(0).from_asset(path.to_string()));
        let root = world
            .spawn((
                WorldAssetRoot(scene),
                ChildOf(entity),
                animation::Playback::new(asset),
            ))
            .observe(imported_meshes_ready)
            .observe(animation::players_ready)
            .id();
        world.entity_mut(entity).insert(ImportedModel {
            path: path.clone(),
            root,
        });
    } else {
        let mesh = mesh_handle(world, meshes, model);
        if world
            .get::<Mesh3d>(entity)
            .is_none_or(|current| current.0 != mesh)
        {
            world
                .entity_mut(entity)
                .insert((Mesh3d(mesh), MeshMaterial3d(material.unwrap().clone())));
        }
    }
}

pub(super) fn update_child(
    world: &mut World,
    meshes: &mut BTreeMap<usize, Handle<Mesh>>,
    entity: Entity,
    owner: Entity,
    model: &ModelAsset,
    transform: Transform,
    [r, g, b]: [f32; 3],
) {
    if world.get::<Visual>(entity).is_none() {
        attach_visual(world, entity, owner, transform);
    }
    if matches!(model.geometry, ModelGeometry::Gltf(_)) {
        update_geometry(world, meshes, entity, model, None, transform);
        return;
    }
    let handle = world
        .get::<MeshMaterial3d<StandardMaterial>>(entity)
        .map(|material| material.0.clone());
    if let Some(handle) = handle {
        update_geometry(world, meshes, entity, model, Some(&handle), transform);
        let color = Color::srgb(r, g, b);
        let mut materials = world.resource_mut::<Assets<StandardMaterial>>();
        if materials
            .get(&handle)
            .is_some_and(|current| current.base_color != color)
        {
            materials.get_mut(&handle).unwrap().base_color = color;
        }
    } else {
        let material = material(world, [r, g, b]);
        update_geometry(world, meshes, entity, model, Some(&material), transform);
    }
}

pub(super) fn validate(
    world: &mut World,
    registry: &SceneRegistry,
    models: &[BlockVisual],
) -> Result<(), String> {
    for model in models {
        let block = registry
            .blocks
            .get(&model.target)
            .and_then(|owner| world.get::<Block>(*owner))
            .ok_or("모델을 변경할 블록이 없습니다.")?;
        if !world
            .resource::<Assets<StandardMaterial>>()
            .contains(&block.material)
        {
            return Err("블록 재질이 없습니다.".into());
        }
    }
    Ok(())
}
pub(super) fn apply(world: &mut World, registry: &mut SceneRegistry, models: Vec<BlockVisual>) {
    for change in models {
        let owner = registry.blocks[&change.target];
        let visual = world.get::<Children>(owner).and_then(|children| {
            children
                .iter()
                .find(|child| world.get::<PrimaryVisual>(*child).is_some())
        });
        if let Some(model) = change.definition.model.as_deref() {
            let transform = change.definition.model_transform();
            let material = world.get::<Block>(owner).unwrap().material.clone();
            let visual = if let Some(visual) = visual {
                update_geometry(
                    world,
                    &mut registry.meshes,
                    visual,
                    model,
                    Some(&material),
                    transform,
                );
                visual
            } else {
                spawn_primary(
                    world,
                    &mut registry.meshes,
                    owner,
                    model,
                    material,
                    transform,
                )
            };
            set_animation(world, visual, change.definition.animation.as_ref());
        } else if let Some(visual) = visual {
            world.entity_mut(visual).despawn();
        }
        crate::preview::update_model_overlays(
            world,
            owner,
            &change.definition,
            change.occupied_cells_changed,
        );
    }
}
