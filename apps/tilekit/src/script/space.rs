use super::*;
use bevy::math::DVec3;

#[path = "space/push.rs"]
mod push;
pub(super) use push::push_out;

const CONTACT_EPSILON: f64 = 1e-9;

#[derive(Clone, Copy)]
pub(super) struct CellVolume {
    pub min: DVec3,
    pub max: DVec3,
}

impl CellVolume {
    pub fn new(min: DVec3) -> Self {
        Self {
            min,
            max: min + DVec3::ONE,
        }
    }

    pub fn translated(self, shift: DVec3) -> Self {
        Self {
            min: self.min + shift,
            max: self.max + shift,
        }
    }

    pub fn overlaps(self, other: Self) -> bool {
        (0..3).all(|axis| self.overlaps_axis(other, axis))
    }

    fn overlaps_axis(self, other: Self, axis: usize) -> bool {
        self.max[axis].min(other.max[axis]) - self.min[axis].max(other.min[axis]) > CONTACT_EPSILON
    }

    pub fn contact(self, other: Self, axis: usize, direction: f64) -> Option<f64> {
        if (0..3).any(|side| side != axis && !self.overlaps_axis(other, side)) {
            return None;
        }
        let gap = if direction > 0. {
            other.min[axis] - self.max[axis]
        } else {
            self.min[axis] - other.max[axis]
        };
        (gap >= -CONTACT_EPSILON).then_some(gap.max(0.))
    }

    pub fn swept(self, axis: usize, distance: f64) -> Self {
        let mut bounds = self;
        bounds.min[axis] += distance.min(0.);
        bounds.max[axis] += distance.max(0.);
        bounds
    }

    pub fn cells(self, include_touching: bool) -> impl Iterator<Item = GridCell> {
        let (min, max) = if include_touching {
            (self.min.ceil() - DVec3::ONE, self.max.floor())
        } else {
            (self.min.floor(), self.max.ceil() - DVec3::ONE)
        };
        (min.x as i32..=max.x as i32).flat_map(move |x| {
            (min.y as i32..=max.y as i32)
                .flat_map(move |y| (min.z as i32..=max.z as i32).map(move |z| GridCell { x, y, z }))
        })
    }
}

pub(super) fn volumes(block: &BlockPlacement) -> impl Iterator<Item = CellVolume> + '_ {
    block
        .definition
        .occupied_cells
        .iter()
        .map(|cell| CellVolume::new(block.world_position + cell.position().as_dvec3()))
}

pub(super) fn collidable_volumes(block: &BlockPlacement) -> impl Iterator<Item = CellVolume> + '_ {
    block
        .definition
        .collidable
        .then_some(block)
        .into_iter()
        .flat_map(volumes)
}

pub(super) fn cell_volume(cell: GridCell) -> CellVolume {
    CellVolume::new(cell.position().as_dvec3())
}

pub(super) fn noncollidable_aligned(
    state: &HostState,
    scene: SceneId,
) -> impl Iterator<Item = &BlockPlacement> {
    state.placements.values().filter(move |block| {
        block.scene == scene
            && !block.definition.collidable
            && !state.fractional.contains(&block.id)
    })
}

pub(super) fn blocks_in_box(
    state: &HostState,
    scene: SceneId,
    min: GridCell,
    max: GridCell,
) -> impl Iterator<Item = &BlockPlacement> {
    let bounds = CellVolume {
        min: min.position().as_dvec3(),
        max: max.position().as_dvec3() + DVec3::ONE,
    };
    let aligned = state
        .occupied
        .range((scene, min)..=(scene, max))
        .filter(|((_, cell), _)| {
            (min.y..=max.y).contains(&cell.y) && (min.z..=max.z).contains(&cell.z)
        })
        .map(|(_, id)| id.as_str());
    let unindexed = fractional_blocks(state, scene)
        .chain(noncollidable_aligned(state, scene))
        .filter(|block| volumes(block).any(|volume| volume.overlaps(bounds)))
        .map(|block| block.id.as_str());
    let ids = aligned.chain(unindexed).collect::<BTreeSet<_>>();
    ids.into_iter().map(|id| &state.placements[id])
}

pub(super) fn fractional_blocks(
    state: &HostState,
    scene: SceneId,
) -> impl Iterator<Item = &BlockPlacement> {
    state
        .fractional
        .iter()
        .map(|id| &state.placements[id])
        .filter(move |part| part.scene == scene)
}

pub(super) fn blocker_at(state: &HostState, scene: SceneId, cell: GridCell) -> Option<&str> {
    state
        .occupied
        .get(&(scene, cell))
        .map(String::as_str)
        .or_else(|| {
            let target = cell_volume(cell);
            fractional_blocks(state, scene)
                .find(|block| collidable_volumes(block).any(|volume| volume.overlaps(target)))
                .map(|block| block.id.as_str())
        })
}

pub(super) fn fractional_supports(state: &HostState, scene: SceneId, cell: GridCell) -> bool {
    let target = cell_volume(cell);
    fractional_blocks(state, scene)
        .flat_map(collidable_volumes)
        .any(|volume| {
            target
                .contact(volume, 1, -1.)
                .is_some_and(|gap| gap <= CONTACT_EPSILON)
        })
}
