//! Independent part ranges after the shared deformer-cache lookup.
//! The render thread keeps one range and a worker evaluates the other.
use super::{GeometryExecution, PosedScene, apply_steps, cached_geometry, skinning_frames};
use crate::deform::parent::CpuGridPreparation;
use crate::geometry_cache::{GeometryCache, PreparedGeometry, mark_active_deformers};
use crate::{model::Model, pose_cache::PoseCache};

#[derive(Default)]
struct Worker {
    pose: PoseCache,
    deformers: Vec<bool>,
}

#[derive(Default)]
pub(crate) struct NativeGeometry {
    pub(crate) helper: bool,
    workers: [Worker; 2],
}

fn split_point(vertices: &[Vec<f32>], active: &[bool]) -> Option<usize> {
    const MINIMUM_COORDINATES_PER_JOB: usize = 4096;
    let work = || {
        vertices
            .iter()
            .zip(active)
            .map(|(part, &active)| if active { part.len() } else { 0 })
    };
    let total = work().sum::<usize>();
    if total < 2 * MINIMUM_COORDINATES_PER_JOB {
        return None;
    }
    let mut covered = 0;
    work()
        .position(|count| {
            covered += count;
            covered >= total / 2
        })
        .filter(|_| total - covered >= MINIMUM_COORDINATES_PER_JOB)
        .map(|index| index + 1)
}

impl NativeGeometry {
    pub(crate) fn apply<'m>(
        &mut self,
        model: &'m Model,
        posed: &PosedScene<'m>,
        cache: &mut GeometryCache,
        vertices: &mut [Vec<f32>],
        (required, values, preparation): (Option<&[bool]>, &[f64], CpuGridPreparation),
    ) {
        cached_geometry(
            model,
            posed,
            cache,
            vertices,
            required,
            |prepared, vertices| {
                let frames = skinning_frames(model, posed);
                let Some(middle) = split_point(vertices, prepared.active) else {
                    apply_steps(
                        model,
                        posed,
                        &frames,
                        prepared,
                        (0, vertices),
                        GeometryExecution::Cpu(preparation),
                    );
                    return;
                };
                let active = prepared.active;
                let run = |worker: &mut Worker, first, parts: &mut [Vec<f32>]| {
                    let range = first..first + parts.len();
                    worker.deformers.resize(model.deformers.len(), false);
                    mark_active_deformers(
                        &model.geometry_deformers[range.clone()],
                        &active[range],
                        &mut worker.deformers,
                    );
                    worker
                        .pose
                        .prepare_for_worker(model, values, &worker.deformers);
                    let posed = worker.pose.pose(model, values);
                    let work = PreparedGeometry {
                        active,
                        deformers: &worker.deformers,
                    };
                    apply_steps(
                        model,
                        &posed,
                        &frames,
                        work,
                        (first, parts),
                        GeometryExecution::Cpu(preparation),
                    );
                };
                let [first, second] = &mut self.workers;
                let (left, right) = vertices.split_at_mut(middle);
                #[cfg(target_os = "android")]
                let _section = crate::android_trace::section(c"Puppet geometry two threads");
                rayon::in_place_scope(|scope| {
                    scope.spawn(|_| run(second, middle, right));
                    run(first, 0, left);
                });
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::split_point;

    #[test]
    fn splits_by_active_coordinates_and_keeps_small_tails_serial() {
        let geometry = [vec![0.0; 4096], vec![0.0; 20_000], vec![0.0; 4096]];
        assert_eq!(split_point(&geometry, &[true, false, true]), Some(1));
        assert_eq!(split_point(&geometry, &[false, true, false]), None);
    }
}
