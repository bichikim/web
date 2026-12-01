use super::*;
use crate::script::AnimationSpec;
use bevy::{
    animation::{
        AnimatedBy, AnimationPlayer, AnimationTargetId, RepeatAnimation, advance_animations,
        animate_targets,
        graph::{AnimationGraph, AnimationGraphHandle, AnimationNodeIndex},
        transition::AnimationTransitions,
    },
    app::AnimationSystems,
    gltf::Gltf,
    world_serialization::{WorldInstanceReady, WorldInstanceSpawner},
};
use std::{collections::HashMap, sync::Arc, time::Duration};

pub(crate) fn install(app: &mut App) {
    app.register_type::<AnimationPlayer>()
        .register_type::<AnimationTargetId>()
        .register_type::<AnimatedBy>()
        .init_resource::<Graphs>()
        .init_resource::<HeldWeights>()
        .add_systems(PostUpdate, apply.before(AnimationSystems))
        .add_systems(
            PostUpdate,
            skip_poses.after(advance_animations).before(animate_targets),
        )
        .add_systems(
            PostUpdate,
            (restore_weights, notify).chain().after(AnimationSystems),
        );
    super::motion::install(app);
}

#[derive(Component)]
pub(super) struct Playback {
    asset: Handle<Gltf>,
    requested: Option<AnimationSpec>,
    players: Vec<Entity>,
    dirty: bool,
    live: Option<Run>,
    clock: super::motion::PoseClock,
}

struct Run {
    index: AnimationNodeIndex,
    clip: Arc<str>,
    started: bool,
    finished: bool,
    looping: bool,
}

impl Playback {
    pub(super) fn new(asset: Handle<Gltf>) -> Self {
        Self {
            asset,
            requested: None,
            players: Vec::new(),
            dirty: false,
            live: None,
            clock: super::motion::PoseClock::default(),
        }
    }
}

#[derive(Resource, Default)]
struct Graphs(HashMap<Handle<Gltf>, ModelGraph>);

struct ModelGraph {
    graph: Handle<AnimationGraph>,
    indices: HashMap<Box<str>, AnimationNodeIndex>,
}

impl ModelGraph {
    fn new(asset: &Gltf, graphs: &mut Assets<AnimationGraph>) -> Self {
        let mut graph = AnimationGraph::new();
        let indices = asset
            .named_animations
            .iter()
            .map(|(name, handle)| (name.clone(), graph.add_clip(handle.clone(), 1., graph.root)))
            .collect();
        Self {
            graph: graphs.add(graph),
            indices,
        }
    }
}

pub(super) fn request(world: &mut World, root: Entity, requested: Option<&AnimationSpec>) {
    if let Some(mut playback) = world.get_mut::<Playback>(root)
        && playback.requested.as_ref() != requested
    {
        playback.requested = requested.cloned();
        playback.dirty = true;
    }
}

pub(super) fn players_ready(
    event: On<WorldInstanceReady>,
    spawner: Res<WorldInstanceSpawner>,
    players: Query<(), With<AnimationPlayer>>,
    mut animations: Query<&mut Playback>,
) {
    if let Ok(mut animation) = animations.get_mut(event.entity) {
        animation.players = spawner
            .iter_instance_entities(event.instance_id)
            .filter(|entity| players.contains(*entity))
            .collect();
        animation.dirty = true;
    }
}

fn apply(
    mut commands: Commands,
    assets: Res<Assets<Gltf>>,
    mut graphs: ResMut<Assets<AnimationGraph>>,
    mut cached: ResMut<Graphs>,
    mut animations: Query<&mut Playback>,
    mut players: Query<(&mut AnimationPlayer, Option<&mut AnimationTransitions>)>,
) {
    for mut animation in &mut animations {
        if !animation.dirty {
            continue;
        }
        let Some(asset) = assets.get(&animation.asset) else {
            continue;
        };
        animation.dirty = false;
        animation.clock = super::motion::PoseClock::default();
        let Some(request) = &animation.requested else {
            animation.live = None;
            for &entity in &animation.players {
                if let Ok((mut player, Some(_))) = players.get_mut(entity) {
                    player.stop_all();
                    commands.entity(entity).remove::<AnimationTransitions>();
                }
            }
            continue;
        };
        let graph = cached
            .0
            .entry(animation.asset.clone())
            .or_insert_with(|| ModelGraph::new(asset, &mut graphs));
        let Some(&index) = graph.indices.get(request.name.as_ref()) else {
            let name = request.name.clone();
            animation.live = None;
            report_error(&format!("GLB 애니메이션 클립을 찾을 수 없습니다. {}", name));
            continue;
        };
        for &entity in &animation.players {
            let Ok((mut player, transitions)) = players.get_mut(entity) else {
                continue;
            };
            if let Some(mut transitions) = transitions {
                play(&mut transitions, &mut player, index, request);
            } else {
                let mut transitions = AnimationTransitions::new();
                play(&mut transitions, &mut player, index, request);
                commands
                    .entity(entity)
                    .insert((AnimationGraphHandle(graph.graph.clone()), transitions));
            }
        }
        let name = request.name.clone();
        let looping = request.looping;
        if let Some(run) = &mut animation.live
            && run.index == index
        {
            run.looping = looping;
        } else {
            animation.live = Some(Run {
                index,
                clip: name,
                started: false,
                finished: false,
                looping,
            });
        }
    }
}

#[derive(Resource, Default)]
struct HeldWeights(Vec<(Entity, AnimationNodeIndex, f32)>);

fn skip_poses(
    time: Res<Time>,
    cameras: Query<(&Camera, &GlobalTransform), With<Camera3d>>,
    mut playbacks: Query<(&mut Playback, &GlobalTransform)>,
    mut players: Query<&mut AnimationPlayer>,
    mut held: ResMut<HeldWeights>,
) {
    for (mut playback, global) in &mut playbacks {
        let playback = &mut *playback;
        let Some(run) = &playback.live else { continue };
        if playback
            .requested
            .as_ref()
            .is_none_or(|request| !request.lod)
        {
            continue;
        }
        let force = !run.started
            || (!run.looping
                && !run.finished
                && playback.players.iter().any(|&entity| {
                    players
                        .get(entity)
                        .ok()
                        .and_then(|player| player.animation(run.index))
                        .is_some_and(|clip| clip.is_finished())
                }));
        let distance = super::motion::camera_distance_squared(global.translation(), &cameras);
        if !playback.clock.due(time.elapsed_secs_f64(), distance, force) {
            for &entity in &playback.players {
                if let Ok(mut player) = players.get_mut(entity) {
                    // Bevy skips zero-weight curves. Time has already advanced this frame.
                    for (&index, clip) in player.playing_animations_mut() {
                        let weight = clip.weight();
                        if weight != 0. {
                            held.0.push((entity, index, weight));
                            clip.set_weight(0.);
                        }
                    }
                }
            }
        }
    }
}

fn restore_weights(mut held: ResMut<HeldWeights>, mut players: Query<&mut AnimationPlayer>) {
    for (entity, index, weight) in held.0.drain(..) {
        if let Ok(mut player) = players.get_mut(entity)
            && let Some(clip) = player.animation_mut(index)
        {
            clip.set_weight(weight);
        }
    }
}

fn notify(
    script: Option<NonSend<ScriptHandle>>,
    mut animations: Query<(&mut Playback, &ChildOf)>,
    players: Query<&AnimationPlayer>,
    nodes: Query<&super::nodes::ManagedNode>,
    visuals: Query<&Visual>,
    blocks: Query<&Block>,
) {
    let Some(script) = script else { return };
    let script = script.borrow();
    for (mut playback, parent) in &mut animations {
        let playback = &mut *playback;
        let Some(run) = &mut playback.live else {
            continue;
        };
        if run.started && (run.looping || run.finished) {
            continue;
        }
        let mut active = playback
            .players
            .iter()
            .filter_map(|entity| players.get(*entity).ok()?.animation(run.index));
        let Some(first) = active.next() else { continue };
        let start = !run.started;
        let end = !run.looping && first.is_finished() && active.all(|value| value.is_finished());
        run.started = true;
        run.finished = end;
        let emit = |started| {
            let visual = parent.parent();
            let result = if let Ok(node) = nodes.get(visual) {
                script.dispatch_animation(node.0, &run.clip, started)
            } else if let Ok(owner) = visuals
                .get(visual)
                .and_then(|visual| blocks.get(visual.owner))
            {
                script.dispatch_animation(owner.id.as_str(), &run.clip, started)
            } else {
                Ok(())
            };
            if let Err(error) = result {
                report_error(&error);
            }
        };
        if start {
            emit(true);
        }
        if end {
            emit(false);
        }
    }
}

fn play(
    transitions: &mut AnimationTransitions,
    player: &mut AnimationPlayer,
    index: AnimationNodeIndex,
    request: &AnimationSpec,
) {
    if transitions.get_main_animation() != Some(index) && request.fade == 0. {
        player.stop_all();
        *transitions = AnimationTransitions::new();
    }
    let active = if transitions.get_main_animation() == Some(index) {
        player.play(index)
    } else {
        transitions.play(player, index, Duration::from_secs_f32(request.fade))
    };
    active
        .set_speed(request.speed)
        .set_repeat(if request.looping {
            RepeatAnimation::Forever
        } else {
            RepeatAnimation::Never
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clip_changes_crossfade_and_parameter_updates_preserve_playback_time() {
        let mut player = AnimationPlayer::default();
        let mut transitions = AnimationTransitions::new();
        let idle = AnimationNodeIndex::new(1);
        let walk = AnimationNodeIndex::new(2);
        let mut settings = AnimationSpec {
            name: "Idle".into(),
            speed: 1.,
            fade: 0.06,
            looping: true,
            lod: true,
        };
        play(&mut transitions, &mut player, idle, &settings);
        player.animation_mut(idle).unwrap().set_seek_time(0.4);
        settings.speed = 2.;
        play(&mut transitions, &mut player, idle, &settings);
        assert_eq!(player.animation(idle).unwrap().seek_time(), 0.4);
        assert_eq!(player.animation(idle).unwrap().speed(), 2.);

        settings.name = "Walk".into();
        play(&mut transitions, &mut player, walk, &settings);
        assert_eq!(transitions.get_main_animation(), Some(walk));
        assert!(player.is_playing_animation(idle));
        assert!(player.is_playing_animation(walk));

        settings.fade = 0.;
        play(&mut transitions, &mut player, idle, &settings);
        assert!(player.is_playing_animation(idle));
        assert!(!player.is_playing_animation(walk));
    }
}
