use super::*;
use crate::script::{MeshGroup, MeshGroupId};
use std::collections::BTreeSet;

pub(super) type GroupKey = (Entity, MeshGroupId);

#[derive(Default)]
pub(super) struct MeshGroups(BTreeMap<GroupKey, Entity>);

impl MeshGroups {
    pub(super) fn parent(
        &mut self,
        world: &mut World,
        owner: Entity,
        path: &[MeshGroup],
        used: &mut BTreeSet<GroupKey>,
    ) -> Entity {
        // Group declarations keep their parent path. Once a group is used in
        // this update, its ancestors have already been updated as well.
        let shared = path
            .iter()
            .rposition(|group| used.contains(&(owner, group.id)));
        let (mut parent, remaining) = match shared {
            Some(index) => (self.0[&(owner, path[index].id)], &path[index + 1..]),
            None => (owner, path),
        };
        for group in remaining {
            let key = (owner, group.id);
            let entity = self.0.entry(key).or_insert_with(|| {
                world
                    .spawn((group.transform, Visibility::Inherited, ChildOf(parent)))
                    .id()
            });
            if world.get::<Transform>(*entity) != Some(&group.transform) {
                world.entity_mut(*entity).insert(group.transform);
            }
            used.insert(key);
            parent = *entity;
        }
        parent
    }

    pub(super) fn retain_used(&mut self, world: &mut World, used: &BTreeSet<GroupKey>) {
        self.0.retain(|key, entity| {
            if used.contains(key) {
                return true;
            }
            if let Ok(entity) = world.get_entity_mut(*entity) {
                entity.despawn();
            }
            false
        });
    }
}
