use super::*;
use bevy::world_serialization::{WorldAssetRoot, WorldInstance, WorldInstanceSpawner};

#[derive(SystemParam)]
pub(super) struct ModelReadiness<'w, 's> {
    children: Query<'w, 's, &'static Children>,
    imports: Query<'w, 's, (&'static WorldAssetRoot, Option<&'static WorldInstance>)>,
    assets: Res<'w, AssetServer>,
    spawner: Res<'w, WorldInstanceSpawner>,
}

pub(super) fn settle(
    script: NonSend<ScriptHandle>,
    registry: Res<SceneRegistry>,
    models: ModelReadiness,
) {
    let script = script.borrow();
    for scene in script.pending_scenes() {
        let Some(&root) = registry.scenes.get(&scene) else {
            continue;
        };
        if let Some(result) = models.ready(root)
            && let Err(error) = script.scene_prepared(scene, result)
        {
            report_error(&error);
        }
    }
}

impl ModelReadiness<'_, '_> {
    fn ready(&self, root: Entity) -> Option<Result<(), String>> {
        let mut waiting = false;
        for entity in self.children.iter_descendants(root) {
            let Ok((asset, instance)) = self.imports.get(entity) else {
                continue;
            };
            if models::import_failed(&self.assets, asset.0.id()) {
                let path = asset.0.path().map_or_else(String::new, ToString::to_string);
                return Some(Err(format!("씬 모델을 읽지 못했습니다. {path}")));
            }
            waiting |= !self.assets.is_loaded_with_dependencies(asset.0.id())
                || !instance.is_some_and(|instance| self.spawner.instance_is_ready(**instance));
        }
        (!waiting).then_some(Ok(()))
    }
}
