use super::*;

pub(super) fn apply_changes(world: &mut World, changes: WorldChanges) -> Result<(), String> {
    world.resource_scope(
        |world, mut registry: Mut<SceneRegistry>| -> Result<(), String> {
            let mut scenes = registry
                .scenes
                .keys()
                .copied()
                .collect::<std::collections::BTreeSet<_>>();
            for scene in &changes.scenes {
                if !scenes.insert(*scene) {
                    return Err("이미 등록된 씬입니다.".into());
                }
            }
            let active = changes.active_scene.unwrap_or(registry.active);
            if !scenes.contains(&active) {
                return Err("활성화할 씬이 없습니다.".into());
            }
            let mut known = registry
                .blocks
                .iter()
                .map(|(id, entity)| {
                    world
                        .get::<Block>(*entity)
                        .map(|block| (id.clone(), block.scene))
                        .ok_or("씬의 블록을 찾을 수 없습니다.")
                })
                .collect::<Result<BTreeMap<_, _>, _>>()
                .map_err(str::to_string)?;
            for id in &changes.despawns {
                known.remove(id);
            }
            for block in &changes.spawns {
                if !scenes.contains(&block.scene)
                    || block
                        .parent
                        .as_ref()
                        .is_some_and(|parent| known.get(parent) != Some(&block.scene))
                    || known.insert(block.id.clone(), block.scene).is_some()
                {
                    return Err("블록의 씬·부모·식별자가 유효하지 않습니다.".into());
                }
            }
            for movement in &changes.moves {
                if !registry.blocks.contains_key(&movement.target)
                    || changes.despawns.contains(&movement.target)
                {
                    return Err("이동할 블록이 없습니다.".into());
                }
            }
            for order in &changes.orders {
                if !scenes.contains(&order.scene)
                    || order
                        .parent
                        .as_ref()
                        .is_some_and(|parent| known.get(parent) != Some(&order.scene))
                    || order
                        .children
                        .iter()
                        .any(|id| known.get(id) != Some(&order.scene))
                {
                    return Err("자식 순서의 씬·블록이 유효하지 않습니다.".into());
                }
            }
            models::validate(world,&registry,&changes.models)?;
            nodes::validate(&registry,&changes.nodes,&scenes,&known)?;
            let colors = changes
                .colors
                .into_iter()
                .map(|change| {
                    let block = registry
                        .blocks
                        .get(&change.target)
                        .and_then(|entity| world.get::<Block>(*entity))
                        .ok_or("색상을 변경할 블록이 없습니다.")?;
                    if !world
                        .resource::<Assets<StandardMaterial>>()
                        .contains(&block.material)
                    {
                        return Err("블록 재질이 없습니다.");
                    }
                    Ok((block.material.clone(), change.color))
                })
                .collect::<Result<Vec<_>, &str>>()
                .map_err(str::to_string)?;
            for scene in changes.scenes {
                let root = world
                    .spawn((SceneRoot, Transform::default(), Visibility::Hidden))
                    .id();
                crate::preview::spawn_grid(world, Vec3::ZERO, Some(root));
                registry.scenes.insert(scene, root);
            }
            for id in &changes.despawns {
                if let Some(entity) = registry.blocks.remove(id)
                    && let Ok(entity) = world.get_entity_mut(entity)
                {
                    entity.despawn();
                }
            }
            for block in changes.spawns {
                let material = models::material(world, block.color);
                let parent = block
                    .parent
                    .as_ref()
                    .map(|parent| registry.blocks[parent])
                    .unwrap_or(registry.scenes[&block.scene]);
                let owner = world
                    .spawn((
                        Block {
                            id: block.id.clone(),
                            scene: block.scene,
                            material: material.clone(),
                        },
                        Transform::from_translation(block.position),
                        Visibility::default(),
                        ChildOf(parent),
                    ))
                    .id();
                if let Some(model) = block.definition.model.as_deref() {
                    let visual = models::spawn_primary(world, &mut registry.meshes, owner, model, material, block.definition.model_transform());
                    models::set_animation(world, visual, block.definition.animation.as_ref());
                }
                crate::preview::spawn_block(world, owner, &block);
                registry
                    .targets
                    .entry(block.scene)
                    .or_insert(block.world_position.as_vec3() + block.definition.model_offset);
                registry.blocks.insert(block.id, owner);
            }
            for movement in changes.moves {
                let entity = registry.blocks[&movement.target];
                world
                    .get_mut::<Transform>(entity)
                    .ok_or("이동할 블록 변환이 없습니다.")?
                    .translation = movement.position;
            }
            models::apply(world,&mut registry,changes.models);
            for order in changes.orders {
                let parent = order
                    .parent
                    .as_ref()
                    .map(|id| registry.blocks[id])
                    .unwrap_or(registry.scenes[&order.scene]);
                let wanted = order
                    .children
                    .iter()
                    .map(|id| registry.blocks[id])
                    .collect::<Vec<_>>();
                let current = world
                    .get::<Children>(parent)
                    .map(|children| children.iter().collect::<Vec<_>>())
                    .unwrap_or_default();
                if wanted.iter().any(|entity| !current.contains(entity)) {
                    return Err("자식 순서의 부모가 일치하지 않습니다.".into());
                }
                let mut reordered = wanted.iter();
                let children = current
                    .into_iter()
                    .map(|entity| {
                        if wanted.contains(&entity) {
                            *reordered.next().unwrap()
                        } else {
                            entity
                        }
                    })
                    .collect::<Vec<_>>();
                world.entity_mut(parent).replace_children(&children);
            }
            for (handle, [r, g, b]) in colors {
                if let Some(mut material) = world
                    .resource_mut::<Assets<StandardMaterial>>()
                    .get_mut(&handle)
                {
                    material.base_color = Color::srgb(r, g, b);
                }
            }
            for (scene, entity) in &registry.scenes {
                world
                    .get_mut::<Visibility>(*entity)
                    .ok_or("씬 루트가 없습니다.")?
                    .set_if_neq(if *scene == active {
                        Visibility::Inherited
                    } else {
                        Visibility::Hidden
                    });
            }
            if active != registry.active {
                let target = registry.targets.get(&active).copied().unwrap_or(Vec3::ZERO);
                for mut camera in world
                    .query_filtered::<&mut Transform, (With<Camera3d>,Without<nodes::ManagedNode>)>()
                    .iter_mut(world)
                {
                    *camera = camera_transform(target);
                }
            }
            nodes::apply(world,&mut registry,changes.nodes,active);
            registry.active = active;
            #[cfg(target_arch = "wasm32")]
            audio::play(world, &registry, changes.sounds);
            Ok(())
        },
    )?;
    super::diagnostics::update(world);
    Ok(())
}
