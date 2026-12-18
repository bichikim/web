//! Per-frame culling, clipping passes and GPU submission.

use super::{Renderer, STRIDE, batch::DrawCommand};
use crate::bounds::{crop_camera, mask_bounds};
use crate::upload::UploadCache;
use std::collections::HashSet;

struct Pass {
    mask: Option<usize>,
    jobs: Vec<DrawCommand>,
}

pub(super) fn write_updates(
    queue: &wgpu::Queue,
    buffer: &wgpu::Buffer,
    cache: &mut UploadCache,
    bytes: &[u8],
) -> (usize, u32) {
    let ranges = cache.update(bytes);
    for range in ranges {
        queue.write_buffer(buffer, range.start as u64, &bytes[range.clone()]);
    }
    (
        ranges.iter().map(|range| range.len()).sum(),
        ranges.len() as u32,
    )
}

struct DrawTarget {
    bounds: [u32; 4],
    viewport_origin: [u32; 2],
}

#[derive(Clone, Copy)]
enum DrawKind {
    Color,
    Mask,
}

impl Renderer {
    fn required_mask(&self, index: usize, seen: &mut HashSet<usize>, order: &mut Vec<usize>) {
        if !seen.insert(index) {
            return;
        }
        for source in &self.masks[index].sources {
            if let Some(nested) = source.mask {
                self.required_mask(nested, seen, order);
            }
        }
        order.push(index);
    }
    fn job(
        &self,
        part: usize,
        mask: Option<usize>,
        inverted: bool,
        kind: DrawKind,
        target: DrawTarget,
        uniforms: &mut Vec<u8>,
    ) -> DrawCommand {
        let DrawTarget {
            bounds,
            viewport_origin,
        } = target;
        let state = &self.display[part];
        let (multiply, screen) = match kind {
            DrawKind::Color => (
                [state[4], state[5], state[6], state[3]],
                [state[7], state[8], state[9]],
            ),
            // Clipping uses texture alpha independently of the source's display effects.
            DrawKind::Mask => ([1.; 4], [0.; 3]),
        };
        let camera = crop_camera(self.camera, bounds, self.width, self.height);
        let clip = mask
            .map(|index| self.masks[index].bounds)
            .unwrap_or([0, 0, 1, 1]);
        let (tile_origin, inverse_atlas_size) = mask
            .and_then(|index| {
                self.mask_tile(index).map(|tile| {
                    let atlas = self.mask_target(index);
                    (
                        tile.origin.map(|value| value as f32),
                        [1.0 / atlas.width as f32, 1.0 / atlas.height as f32],
                    )
                })
            })
            .unwrap_or(([0.; 2], [0.; 2]));
        let values: [f32; 24] = [
            camera[0],
            camera[1],
            camera[2],
            camera[3],
            multiply[0],
            multiply[1],
            multiply[2],
            multiply[3],
            screen[0],
            screen[1],
            screen[2],
            tile_origin[0],
            f32::from(mask.is_some()),
            f32::from(inverted),
            inverse_atlas_size[0],
            inverse_atlas_size[1],
            clip[0] as f32,
            clip[1] as f32,
            clip[2] as f32,
            clip[3] as f32,
            bounds[0] as f32 - viewport_origin[0] as f32,
            bounds[1] as f32 - viewport_origin[1] as f32,
            tile_origin[1],
            0.,
        ];
        let slot = uniforms.len();
        uniforms.resize(slot + STRIDE, 0);
        uniforms[slot..slot + 96].copy_from_slice(bytemuck::cast_slice(&values));
        DrawCommand {
            indices: self.parts[part].indices.clone(),
            slot: slot as u32,
            texture: self.parts[part].texture,
            mask,
            multiply: matches!(kind, DrawKind::Color) && state[12] > 0.5,
        }
    }

    fn cull_on_cpu(&mut self, vertices: &[f32]) {
        self.index_data.copy_from_slice(&self.rest_indices);
        for (index, part) in self.parts.iter().enumerate() {
            if self.display[index][11] < 0.5 {
                continue;
            }
            for offset in (part.indices.start as usize..part.indices.end as usize).step_by(3) {
                let ids = &self.rest_indices[offset..offset + 3];
                use super::cull::determinant;
                if determinant(vertices, ids) * determinant(&self.rest, ids) < 0. {
                    self.index_data[offset + 1] = ids[0];
                    self.index_data[offset + 2] = ids[0];
                }
            }
        }

        let (bytes, calls) = write_updates(
            &self.queue,
            &self.indices,
            &mut self.index_upload,
            bytemuck::cast_slice(&self.index_data),
        );
        self.upload_bytes += bytes;
        self.upload_calls += calls;
    }

    pub fn render(&mut self, vertices: &[f32], display: &[f32]) -> Result<(), String> {
        self.render_geometry(vertices, display, None)
    }
    pub(crate) fn render_geometry(
        &mut self,
        vertices: &[f32],
        display: &[f32],
        resident: Option<&wgpu::Buffer>,
    ) -> Result<(), String> {
        let alpha_size = self.alpha_size.take();
        if vertices.len() != self.rest.len() {
            return Err("vertex count".into());
        }
        if !display.len().is_multiple_of(13) {
            return Err("Incomplete GPU display record".into());
        }
        for row in display.chunks_exact(13) {
            let index = row[0] as usize;
            let part = self
                .display
                .get_mut(index)
                .filter(|_| row[0] == index as f32)
                .ok_or("Invalid GPU display record")?;
            part.copy_from_slice(row);
        }
        (self.upload_bytes, self.upload_calls) = if resident.is_some() {
            (0, 0)
        } else {
            write_updates(
                &self.queue,
                &self.positions,
                &mut self.position_upload,
                bytemuck::cast_slice(vertices),
            )
        };
        let culling = self.display.iter().any(|row| row[11] >= 0.5);
        if culling && self.cull.is_none() {
            self.cull_on_cpu(vertices);
        }
        let mut seen = HashSet::new();
        let mut order = vec![];
        for row in display.chunks_exact(13) {
            let index = row[0] as usize;
            if row[1] > 0.5
                && row[2] > 0.5
                && row[3] > 0.
                && !self.parts[index].indices.is_empty()
                && let Some(mask) = self.parts[index].mask
            {
                self.required_mask(mask, &mut seen, &mut order);
            }
        }
        for index in &order {
            let points = self.masks[*index].vertices.iter().map(|index| {
                [
                    vertices[*index as usize * 2],
                    vertices[*index as usize * 2 + 1],
                ]
            });
            let mut bounds = mask_bounds(points, self.camera, self.width, self.height);
            let retained = self.masks[*index].bounds;
            bounds[2] = bounds[2].max(retained[2]);
            bounds[3] = bounds[3].max(retained[3]);
            let capacity =
                |value: u32, limit: u32| value.div_ceil(64).saturating_mul(64).min(limit).max(1);
            bounds[2] = capacity(bounds[2], self.width);
            bounds[3] = capacity(bounds[3], self.height);
            self.masks[*index].bounds = bounds;
        }
        self.prepare_mask_targets(&order);
        let mut uniforms = std::mem::take(&mut self.uniform_data);
        uniforms.clear();
        let mut passes = vec![];
        for index in &order {
            let bounds = self.masks[*index].bounds;
            let viewport_origin = self.mask_tile(*index).map_or([0; 2], |tile| tile.origin);
            let jobs = self.masks[*index]
                .sources
                .iter()
                .filter(|s| !self.parts[s.part].indices.is_empty())
                .map(|s| {
                    self.job(
                        s.part,
                        s.mask,
                        s.inverted,
                        DrawKind::Mask,
                        DrawTarget {
                            bounds,
                            viewport_origin,
                        },
                        &mut uniforms,
                    )
                })
                .collect::<Vec<_>>();
            passes.push(Pass {
                mask: Some(*index),
                jobs,
            });
        }
        let jobs = display
            .chunks_exact(13)
            .filter(|r| {
                r[1] > 0.5
                    && r[2] > 0.5
                    && r[3] > 0.
                    && !self.parts[r[0] as usize].indices.is_empty()
            })
            .map(|r| {
                let index = r[0] as usize;
                self.job(
                    index,
                    self.parts[index].mask,
                    r[10] > 0.5,
                    DrawKind::Color,
                    DrawTarget {
                        bounds: [0, 0, self.width, self.height],
                        viewport_origin: [0; 2],
                    },
                    &mut uniforms,
                )
            })
            .collect::<Vec<_>>();
        passes.push(Pass { mask: None, jobs });
        self.uniform_data = uniforms;
        let (bytes, calls) = write_updates(
            &self.queue,
            &self.uniform,
            &mut self.uniform_upload,
            &self.uniform_data,
        );
        self.upload_bytes += bytes;
        self.upload_calls += calls;
        let acquired = {
            #[cfg(target_os = "android")]
            let _trace = crate::android::trace::section(c"Puppet acquire buffer");
            self.surface.get_current_texture()
        };
        #[cfg(target_os = "android")]
        let acquired = if matches!(acquired, wgpu::CurrentSurfaceTexture::Outdated) {
            self.surface.configure(&self.device, &self.config);
            self.surface.get_current_texture()
        } else {
            acquired
        };
        let frame = match acquired {
            wgpu::CurrentSurfaceTexture::Success(frame)
            | wgpu::CurrentSurfaceTexture::Suboptimal(frame) => frame,
            #[cfg(target_os = "android")]
            wgpu::CurrentSurfaceTexture::Occluded
            | wgpu::CurrentSurfaceTexture::Timeout
            | wgpu::CurrentSurfaceTexture::Outdated
            | wgpu::CurrentSurfaceTexture::Lost => return Ok(()),
            other => return Err(format!("Surface acquisition: {other:?}")),
        };
        #[cfg(target_os = "android")]
        if let Some(picture) = &mut self.backdrop_picture {
            picture.prepare(&self.queue, [self.width, self.height], self.picture_view);
        }
        let surface_view = frame.texture.create_view(&Default::default());
        // CAMetalLayer drawables are render attachments only. A pick request resolves
        // into a sampleable GPU texture and presents that same image through a GPU blit.
        let needs_alpha_target = alpha_size.is_some() && self.surface_blit.is_some();
        #[cfg(target_os = "android")]
        let needs_blur_target = self.backdrop_blur_layout.active();
        #[cfg(not(target_os = "android"))]
        let needs_blur_target = false;
        if needs_alpha_target || needs_blur_target {
            self.alpha_target.get_or_insert_with(|| {
                super::resources::color_target(
                    &self.device,
                    (&self.texture_layout, &self.sampler),
                    [self.width, self.height],
                    self.config.format,
                    1,
                    1,
                )
            });
        }
        let alpha_target = self
            .alpha_target
            .as_ref()
            .filter(|_| needs_alpha_target || needs_blur_target);
        let color_view = alpha_target.map_or(&surface_view, |target| &target.view);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        let positions = resident.unwrap_or(&self.positions);
        if culling && let Some(cull) = &mut self.cull {
            let (bytes, calls) = cull.encode(
                &self.device,
                &self.queue,
                &mut encoder,
                &self.display,
                positions,
                &self.indices,
            );
            self.upload_bytes += bytes;
            self.upload_calls += calls;
        }
        self.draws = 0;
        self.batches = 0;
        let atlas_active = self.active_mask_atlas().is_some();
        self.mask_passes = if let Some(atlas) = self.active_mask_atlas() {
            let (mut batches, mut draws) = (0, 0);
            for (depth, target) in atlas.targets.iter().enumerate() {
                let mut pass =
                    start_color_pass(&mut encoder, &target.view, target.multisampled.as_ref());
                for planned in passes.iter().filter(|planned| {
                    planned
                        .mask
                        .is_some_and(|index| self.masks[index].depth == depth)
                }) {
                    let index = planned.mask.unwrap();
                    let [x, y] = self.mask_tile(index).unwrap().origin;
                    let [_, _, width, height] = self.masks[index].bounds;
                    pass.set_viewport(x as f32, y as f32, width as f32, height as f32, 0.0, 1.0);
                    pass.set_scissor_rect(x, y, width, height);
                    batches +=
                        self.draw_batches(&mut pass, &planned.jobs, true, positions, culling);
                    draws += planned.jobs.len() as u32;
                }
            }
            let layers = atlas.targets.len() as u32;
            self.batches += batches;
            self.draws += draws;
            layers
        } else {
            order.len() as u32
        };
        for planned in passes
            .iter()
            .filter(|pass| !atlas_active || pass.mask.is_none())
        {
            // The final color pass resolves directly into the surface. Only masks need
            // separate resolved textures because later passes sample them.
            let (resolved, multisampled) = match planned.mask {
                Some(index) => {
                    let target = self.masks[index].target.as_ref().unwrap();
                    (&target.view, target.multisampled.as_ref())
                }
                None => (color_view, self.multisampled_output.as_ref()),
            };
            let mut pass = start_color_pass(&mut encoder, resolved, multisampled);
            let batches = self.draw_batches(
                &mut pass,
                &planned.jobs,
                planned.mask.is_some(),
                positions,
                culling,
            );
            #[cfg(target_os = "android")]
            if planned.mask.is_none() {
                pass.set_scissor_rect(0, 0, self.width, self.height);
                if let Some(picture) = &self.backdrop_picture {
                    picture.draw(&mut pass);
                } else if let Some(backdrop) = &self.backdrop {
                    backdrop.draw(&mut pass);
                }
            }
            drop(pass);
            self.batches += batches;
            self.draws += planned.jobs.len() as u32;
        }
        if let Some(size) = alpha_size {
            let sampler = self
                .alpha_sampler
                .get_or_insert_with(|| super::alpha::AlphaSampler::new(&self.device));
            self.alpha_readback =
                Some(sampler.encode(&self.device, &self.queue, &mut encoder, color_view, size));
        }
        #[cfg(target_os = "android")]
        if let Some(target) = alpha_target.filter(|_| needs_blur_target) {
            let blur = self.backdrop_blur.get_or_insert_with(|| {
                super::backdrop_blur::BackdropBlur::new(
                    &self.device,
                    &self.texture_layout,
                    self.config.format,
                )
            });
            blur.render(
                &mut encoder,
                &self.device,
                &self.queue,
                target,
                &surface_view,
                &self.texture_layout,
                &self.sampler,
                self.config.format,
                &self.backdrop_blur_layout,
            );
        }
        if let Some((target, pipeline)) = alpha_target
            .filter(|_| !needs_blur_target)
            .zip(self.surface_blit.as_ref())
        {
            let attachments = [Some(wgpu::RenderPassColorAttachment {
                view: &surface_view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })];
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &attachments,
                ..Default::default()
            });
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &target.group, &[]);
            pass.draw(0..3, 0..1);
        }
        {
            #[cfg(target_os = "android")]
            let _trace = crate::android::trace::section(c"Puppet submit");
            self.queue.submit([encoder.finish()]);
        }
        frame.present();
        #[cfg(target_os = "android")]
        {
            self.submitted_frames += 1;
        }
        Ok(())
    }
}

fn start_color_pass<'a>(
    encoder: &'a mut wgpu::CommandEncoder,
    resolved: &wgpu::TextureView,
    multisampled: Option<&wgpu::TextureView>,
) -> wgpu::RenderPass<'a> {
    let attachments = [Some(wgpu::RenderPassColorAttachment {
        view: multisampled.unwrap_or(resolved),
        depth_slice: None,
        resolve_target: multisampled.map(|_| resolved),
        ops: wgpu::Operations {
            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
            // Only the resolved image is sampled by later passes.
            store: if multisampled.is_some() {
                wgpu::StoreOp::Discard
            } else {
                wgpu::StoreOp::Store
            },
        },
    })];
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        color_attachments: &attachments,
        ..Default::default()
    })
}
