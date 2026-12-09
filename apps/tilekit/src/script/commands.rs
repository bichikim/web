use super::*;

#[derive(Debug, Default, PartialEq)]
pub struct WorldChanges {
    pub scenes: Vec<SceneId>,
    pub removed_scenes: Vec<SceneId>,
    pub active_scene: Option<SceneId>,
    pub spawns: Vec<BlockPlacement>,
    pub despawns: Vec<String>,
    pub colors: Vec<ColorChange>,
    pub moves: Vec<BlockMove>,
    pub orders: Vec<BlockOrder>,
    pub models: Vec<BlockVisual>,
    pub nodes: NodeChanges,
    pub sounds: Vec<SoundPlayback>,
}

#[derive(Debug, Default, PartialEq)]
pub enum NodeChanges {
    #[default]
    Unchanged,
    Replace(Vec<SceneNode>),
    Update(BTreeMap<usize, SceneNode>),
}

impl NodeChanges {
    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn iter(&self) -> impl Iterator<Item = &SceneNode> {
        let (layout, updates) = match self {
            Self::Unchanged => (None, None),
            Self::Replace(layout) => (Some(layout), None),
            Self::Update(updates) => (None, Some(updates)),
        };
        layout
            .into_iter()
            .flatten()
            .chain(updates.into_iter().flat_map(BTreeMap::values))
    }

    fn merge(&mut self, next: Self) {
        match next {
            Self::Unchanged => {}
            Self::Replace(_) => *self = next,
            Self::Update(updates) => match self {
                Self::Unchanged => *self = Self::Update(updates),
                Self::Replace(layout) => {
                    // The indices refer to the layout from the last replacement.
                    for (index, node) in updates {
                        layout[index] = node;
                    }
                }
                Self::Update(pending) => pending.extend(updates),
            },
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockVisual {
    pub target: String,
    pub definition: Arc<blocks::BlockDefinition>,
    pub occupied_cells_changed: bool,
}

#[derive(Debug, PartialEq)]
pub struct ColorChange {
    pub target: String,
    pub color: [f32; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockMove {
    pub target: String,
    pub position: Vec3,
    pub world_cell: GridCell,
    pub world_position: bevy::math::DVec3,
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockOrder {
    pub scene: SceneId,
    pub parent: Option<String>,
    pub children: Vec<String>,
}

pub(super) enum GameCommand {
    CreateScene(SceneId),
    RemoveScene(SceneId),
    ActivateScene(SceneId),
    Spawn(BlockPlacement),
    SpawnTree(Vec<BlockPlacement>),
    Despawn(Vec<String>),
    SetColor(ColorChange),
    PlaySound(SoundPlayback),
    Layout(WorldChanges),
}

fn merge_changes(changes: &mut WorldChanges, next: WorldChanges) {
    changes.nodes.merge(next.nodes);
    changes.sounds.extend(next.sounds);
    changes.scenes.extend(next.scenes);
    for scene in next.removed_scenes {
        if let Some(index) = changes.scenes.iter().position(|created| *created == scene) {
            changes.scenes.remove(index);
        } else {
            changes.removed_scenes.push(scene);
        }
    }
    changes.active_scene = next.active_scene.or(changes.active_scene);
    for id in next.despawns {
        changes.spawns.retain(|block| block.id != id);
        changes.colors.retain(|color| color.target != id);
        changes.models.retain(|model| model.target != id);
        changes.moves.retain(|movement| movement.target != id);
        if !changes.despawns.contains(&id) {
            changes.despawns.push(id);
        }
    }
    changes.spawns.extend(next.spawns);
    for movement in next.moves {
        if let Some(block) = changes
            .spawns
            .iter_mut()
            .find(|block| block.id == movement.target)
        {
            block.position = movement.position;
            block.world_cell = movement.world_cell;
            block.world_position = movement.world_position;
        } else {
            changes.moves.retain(|old| old.target != movement.target);
            changes.moves.push(movement);
        }
    }
    for mut model in next.models {
        if let Some(block) = changes
            .spawns
            .iter_mut()
            .find(|block| block.id == model.target)
        {
            block.definition = model.definition;
        } else {
            changes.models.retain(|old| {
                if old.target != model.target {
                    return true;
                }
                model.occupied_cells_changed |= old.occupied_cells_changed;
                false
            });
            changes.models.push(model);
        }
    }
    for change in next.colors {
        if let Some(block) = changes
            .spawns
            .iter_mut()
            .find(|block| block.id == change.target)
        {
            block.color = change.color;
        } else {
            changes.colors.push(change);
        }
    }
    for order in next.orders {
        changes
            .orders
            .retain(|old| old.scene != order.scene || old.parent != order.parent);
        changes.orders.push(order);
    }
    let is_removed = |id: &str| {
        changes.despawns.iter().any(|old| old == id)
            && !changes.spawns.iter().any(|block| block.id == id)
    };
    changes
        .orders
        .retain(|order| order.parent.as_deref().is_none_or(|id| !is_removed(id)));
    for order in &mut changes.orders {
        order.children.retain(|id| !is_removed(id));
    }
}

pub(super) fn world_changes(commands: impl Iterator<Item = GameCommand>) -> WorldChanges {
    commands.fold(WorldChanges::default(), |mut changes, command| {
        let next = match command {
            GameCommand::CreateScene(scene) => WorldChanges {
                scenes: vec![scene],
                ..default()
            },
            GameCommand::RemoveScene(scene) => WorldChanges {
                removed_scenes: vec![scene],
                ..default()
            },
            GameCommand::ActivateScene(scene) => WorldChanges {
                active_scene: Some(scene),
                ..default()
            },
            GameCommand::Spawn(block) => WorldChanges {
                spawns: vec![block],
                ..default()
            },
            GameCommand::SpawnTree(blocks) => WorldChanges {
                spawns: blocks,
                ..default()
            },
            GameCommand::Despawn(ids) => WorldChanges {
                despawns: ids,
                ..default()
            },
            GameCommand::SetColor(change) => WorldChanges {
                colors: vec![change],
                ..default()
            },
            GameCommand::PlaySound(sound) => WorldChanges {
                sounds: vec![sound],
                ..default()
            },
            GameCommand::Layout(next) => next,
        };
        merge_changes(&mut changes, next);
        changes
    })
}

pub(super) fn initial_changes(
    commands: impl Iterator<Item = GameCommand>,
) -> mlua::Result<WorldChanges> {
    let changes = world_changes(commands);
    if !changes.colors.is_empty() {
        return Err(mlua::Error::runtime("존재하지 않는 블록입니다."));
    }
    Ok(changes)
}

pub(super) fn push_command(
    commands: &mut Vec<GameCommand>,
    command: GameCommand,
) -> mlua::Result<()> {
    if commands.len() >= MAX_COMMANDS {
        return Err(mlua::Error::runtime("이벤트당 명령은 16개까지 허용합니다."));
    }
    commands.push(command);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn light(id: u64, intensity: f32) -> SceneNode {
        SceneNode {
            id,
            scene: SceneId::DEFAULT,
            parent: None,
            position: Vec3::ZERO,
            placed: true,
            value: NodeValue::PointLight {
                color: [1.; 3],
                intensity,
                range: 20.,
                shadows: false,
            },
        }
    }

    fn layout(nodes: NodeChanges) -> GameCommand {
        GameCommand::Layout(WorldChanges { nodes, ..default() })
    }

    #[test]
    fn node_updates_keep_distinct_nodes_and_the_last_value_for_each_index() {
        let changes = world_changes(
            [
                layout(NodeChanges::Update(BTreeMap::from([
                    (0, light(1, 100.)),
                    (2, light(3, 200.)),
                ]))),
                layout(NodeChanges::Update(BTreeMap::from([(0, light(1, 300.))]))),
            ]
            .into_iter(),
        );

        assert_eq!(
            changes.nodes,
            NodeChanges::Update(BTreeMap::from([(0, light(1, 300.)), (2, light(3, 200.)),]))
        );
    }

    #[test]
    fn node_updates_use_the_indices_of_the_last_replacement_in_the_frame() {
        let changes = world_changes(
            [
                layout(NodeChanges::Update(BTreeMap::from([(2, light(3, 200.))]))),
                layout(NodeChanges::Replace(vec![light(3, 200.), light(1, 100.)])),
                layout(NodeChanges::Update(BTreeMap::from([(0, light(3, 400.))]))),
            ]
            .into_iter(),
        );

        assert_eq!(
            changes.nodes,
            NodeChanges::Replace(vec![light(3, 400.), light(1, 100.)])
        );
    }
}
