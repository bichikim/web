//! Packs independent masks into separate viewports of the same texture.
use std::cmp::Reverse;

use super::{
    Renderer,
    resources::{Target, target},
    scene::Mask,
};

const MAX_ATLAS_EDGE: u32 = 4096;

#[derive(Clone, Copy)]
pub(super) struct Tile {
    pub(super) depth: usize,
    pub(super) origin: [u32; 2],
}

#[derive(Default)]
pub(super) struct MaskAtlas {
    pub(super) targets: Vec<Target>,
    tiles: Vec<Option<Tile>>,
    layout: Vec<(usize, u32, u32)>,
}

struct PackedLayer {
    width: u32,
    height: u32,
    origins: Vec<(usize, [u32; 2])>,
}

fn pack(sizes: &[(usize, u32, u32)], limit: u32) -> Option<PackedLayer> {
    let mut ordered = sizes.to_vec();
    ordered.sort_by_key(|&(index, width, height)| (Reverse(height), Reverse(width), index));
    let mut width = sizes
        .iter()
        .map(|&(_, width, _)| width)
        .max()?
        .checked_next_power_of_two()?;
    let mut best: Option<PackedLayer> = None;
    while width <= limit {
        let (mut x, mut y, mut row_height) = (0, 0, 0);
        let mut origins = Vec::with_capacity(sizes.len());
        for &(index, tile_width, tile_height) in &ordered {
            if x + tile_width > width {
                x = 0;
                y += row_height;
                row_height = 0;
            }
            if y + tile_height > limit {
                break;
            }
            origins.push((index, [x, y]));
            x += tile_width;
            row_height = row_height.max(tile_height);
        }
        let height = (y + row_height).next_power_of_two();
        if origins.len() == sizes.len()
            && height <= limit
            && best
                .as_ref()
                .is_none_or(|old| width * height < old.width * old.height)
        {
            best = Some(PackedLayer {
                width,
                height,
                origins,
            });
        }
        width *= 2;
    }
    best
}

impl MaskAtlas {
    fn active(&self) -> bool {
        !self.targets.is_empty()
    }

    fn tile(&self, index: usize) -> Option<Tile> {
        self.tiles.get(index).copied().flatten()
    }

    fn prepare(
        &mut self,
        order: &[usize],
        masks: &[Mask],
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        sampler: &wgpu::Sampler,
        samples: u32,
    ) {
        let dimensions = order.iter().map(|&index| {
            let [_, _, width, height] = masks[index].bounds;
            (index, width, height)
        });
        if self.layout.iter().copied().eq(dimensions.clone()) {
            return;
        }
        self.layout.clear();
        self.layout.extend(dimensions);
        self.tiles.clear();
        let depths = order
            .iter()
            .map(|&index| masks[index].depth + 1)
            .max()
            .unwrap_or(0);
        if depths == 0 || depths >= order.len() {
            self.targets.clear();
            return;
        }

        // A mask only samples targets at lower depths. Each depth uses a distinct attachment.
        let mut groups = vec![Vec::new(); depths];
        for &(index, width, height) in &self.layout {
            groups[masks[index].depth].push((index, width, height));
        }
        let limit = device.limits().max_texture_dimension_2d.min(MAX_ATLAS_EDGE);
        let packed: Option<Vec<_>> = groups.iter().map(|group| pack(group, limit)).collect();
        let unpacked_area: u64 = self
            .layout
            .iter()
            .map(|&(_, width, height)| u64::from(width) * u64::from(height))
            .sum();
        // Keep separate targets when power-of-two padding would more than double their area.
        let Some(packed) = packed.filter(|packed| {
            packed
                .iter()
                .map(|layer| u64::from(layer.width) * u64::from(layer.height))
                .sum::<u64>()
                <= 2 * unpacked_area
        }) else {
            self.targets.clear();
            return;
        };
        self.tiles.resize(masks.len(), None);
        self.targets.truncate(packed.len());
        for (depth, layer) in packed.into_iter().enumerate() {
            let create = || {
                target(
                    device,
                    layout,
                    sampler,
                    layer.width,
                    layer.height,
                    1,
                    samples,
                )
            };
            if let Some(existing) = self.targets.get_mut(depth) {
                if (existing.width, existing.height) != (layer.width, layer.height) {
                    *existing = create();
                }
            } else {
                self.targets.push(create());
            }
            for (index, origin) in layer.origins {
                self.tiles[index] = Some(Tile { depth, origin });
            }
        }
    }
}

impl Renderer {
    pub(super) fn active_mask_atlas(&self) -> Option<&MaskAtlas> {
        self.mask_atlas.as_ref().filter(|atlas| atlas.active())
    }

    pub(super) fn mask_tile(&self, index: usize) -> Option<Tile> {
        self.active_mask_atlas().and_then(|atlas| atlas.tile(index))
    }

    pub(super) fn mask_target(&self, index: usize) -> &Target {
        match self.mask_tile(index) {
            Some(tile) => &self.mask_atlas.as_ref().unwrap().targets[tile.depth],
            None => self.masks[index].target.as_ref().unwrap(),
        }
    }

    pub(super) fn prepare_mask_targets(&mut self, order: &[usize]) {
        if let Some(atlas) = &mut self.mask_atlas {
            atlas.prepare(
                order,
                &self.masks,
                &self.device,
                &self.texture_layout,
                &self.sampler,
                self.samples,
            );
            if atlas.active() {
                for &index in order {
                    self.masks[index].target = None;
                }
                return;
            }
        }
        for &index in order {
            let mask = &mut self.masks[index];
            let [_, _, width, height] = mask.bounds;
            if mask
                .target
                .as_ref()
                .is_none_or(|value| (value.width, value.height) != (width, height))
            {
                mask.target = Some(target(
                    &self.device,
                    &self.texture_layout,
                    &self.sampler,
                    width,
                    height,
                    1,
                    self.samples,
                ));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::pack;

    #[test]
    fn places_unequal_tiles_without_overlap() {
        let sizes = [(0, 256, 320), (1, 64, 384), (2, 192, 192), (3, 320, 64)];
        let atlas = pack(&sizes, 1024).unwrap();
        assert_eq!(atlas.origins.len(), sizes.len());
        assert!(atlas.width.is_power_of_two() && atlas.height.is_power_of_two());
        let tiles: Vec<_> = atlas
            .origins
            .iter()
            .map(|&(index, [x, y])| {
                let (_, width, height) = sizes[index];
                assert!(x + width <= atlas.width && y + height <= atlas.height);
                [x, y, x + width, y + height]
            })
            .collect();
        for (index, &[left, top, right, bottom]) in tiles.iter().enumerate() {
            for &[x0, y0, x1, y1] in &tiles[index + 1..] {
                assert!(right <= x0 || x1 <= left || bottom <= y0 || y1 <= top);
            }
        }
    }

    #[test]
    fn rejects_tiles_or_layers_that_exceed_the_texture_limit() {
        assert!(pack(&[(0, 513, 128)], 512).is_none());
        assert!(pack(&[(0, 384, 384), (1, 384, 384)], 512).is_none());
        assert!(pack(&[], 512).is_none());
    }
}
