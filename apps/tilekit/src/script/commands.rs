use super::*;

#[derive(Debug, Default, PartialEq)]
pub struct WorldChanges {
    pub scenes: Vec<SceneId>,
    pub active_scene: Option<SceneId>,
    pub spawns: Vec<BlockPlacement>,
    pub despawns: Vec<String>,
    pub colors: Vec<ColorChange>,
    pub moves: Vec<BlockMove>,
    pub orders: Vec<BlockOrder>,
    pub models: Vec<BlockVisual>,
    pub nodes: Option<Vec<SceneNode>>,
    pub sounds: Vec<SoundPlayback>,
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
    ActivateScene(SceneId),
    Spawn(BlockPlacement),
    SpawnTree(Vec<BlockPlacement>),
    Despawn(Vec<String>),
    SetColor(ColorChange),
    PlaySound(SoundPlayback),
    Layout(WorldChanges),
}

fn merge_changes(changes: &mut WorldChanges, next: WorldChanges) {
    changes.nodes = next.nodes.or(changes.nodes.take());
    changes.sounds.extend(next.sounds);
    changes.scenes.extend(next.scenes);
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
