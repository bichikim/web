use super::*;

pub(in crate::script) fn push_out(
    blocks: &mut BTreeMap<String, BlockPlacement>,
    placed: &BTreeSet<String>,
    enabled: &BTreeSet<String>,
) -> Option<BTreeMap<String, DVec3>> {
    let mut pushed = BTreeMap::new();
    for gate in enabled {
        let gate = &blocks[gate];
        let shape = volumes(gate).collect::<Vec<_>>();
        let targets = placed
            .iter()
            .filter(|id| **id != gate.id && blocks[*id].scene == gate.scene)
            .cloned()
            .collect::<Vec<_>>();
        for id in targets {
            let target = &blocks[&id];
            if !collidable_volumes(target).any(|cell| shape.iter().any(|part| cell.overlaps(*part)))
            {
                continue;
            }
            let moving = blocks
                .values()
                .filter(|block| in_subtree(blocks, block, &id))
                .map(|block| block.id.clone())
                .collect::<BTreeSet<_>>();
            if !moving.is_disjoint(enabled) {
                return None;
            }
            let shift = find_exit(blocks, placed, enabled, &moving, target.scene)?;
            GridCell::containing(target.position.as_dvec3() + shift).ok()?;
            for member in moving {
                let block = blocks.get_mut(&member)?;
                block.world_position += shift;
                block.world_cell = GridCell::containing(block.world_position).ok()?;
                if member == id {
                    block.position += shift.as_vec3();
                }
            }
            *pushed.entry(id).or_insert(DVec3::ZERO) += shift;
        }
    }
    Some(pushed)
}

fn in_subtree<'a>(
    blocks: &'a BTreeMap<String, BlockPlacement>,
    mut block: &'a BlockPlacement,
    root: &str,
) -> bool {
    while block.id != root {
        let Some(parent) = block.parent.as_ref().and_then(|id| blocks.get(id)) else {
            return false;
        };
        block = parent;
    }
    true
}

fn find_exit(
    blocks: &BTreeMap<String, BlockPlacement>,
    placed: &BTreeSet<String>,
    enabled: &BTreeSet<String>,
    moving: &BTreeSet<String>,
    scene: SceneId,
) -> Option<DVec3> {
    let body = moving
        .intersection(placed)
        .flat_map(|id| collidable_volumes(&blocks[id]))
        .collect::<Vec<_>>();
    let boundaries = moving
        .iter()
        .map(|id| &blocks[id])
        .flat_map(|block| {
            std::iter::once(block.world_position).chain(volumes(block).map(|v| v.min))
        })
        .collect::<Vec<_>>();
    let obstacles = placed
        .difference(moving)
        .map(|id| &blocks[id])
        .filter(|block| block.scene == scene)
        .flat_map(|block| {
            let pushing = enabled.contains(&block.id)
                && collidable_volumes(block)
                    .any(|volume| body.iter().any(|cell| cell.overlaps(volume)));
            collidable_volumes(block).map(move |volume| (volume, pushing))
        })
        .collect::<Vec<_>>();
    let supports = |shift| {
        body.iter().any(|cell| {
            obstacles.iter().any(|(other, _)| {
                cell.translated(shift)
                    .contact(*other, 1, -1.)
                    .is_some_and(|gap| gap <= CONTACT_EPSILON)
            })
        })
    };
    let grounded = supports(DVec3::ZERO);
    (1..=blocks::MAX_CELLS).find_map(|distance| {
        [(-DVec3::X, 0), (DVec3::X, 0), (-DVec3::Z, 2), (DVec3::Z, 2)]
            .into_iter()
            .find_map(|(direction, axis)| {
                let shift = direction * distance as f64;
                if boundaries
                    .iter()
                    .any(|point| GridCell::containing(*point + shift).is_err())
                {
                    return None;
                }
                let blocked = body.iter().any(|cell| {
                    let swept = cell.swept(axis, shift[axis]);
                    let destination = cell.translated(shift);
                    obstacles.iter().any(|(other, pushing)| {
                        if *pushing {
                            destination.overlaps(*other)
                        } else {
                            swept.overlaps(*other)
                        }
                    })
                });
                (!blocked && (!grounded || supports(shift))).then_some(shift)
            })
    })
}
