//! Runtime for Poffo models: a Rust port of the TypeScript player's evaluation path.
//!
//! A [`Model`] compiles a validated [`poffo_format::Document`]; a [`Player`] owns playback
//! state (overrides, motions, physics) and produces a [`Frame`] each update: parameter
//! values, deformed vertices per part and the paint-ordered [`PartPlan`]s a renderer draws.
//! Deformed vertices are stored as `f32` at the same points as the TypeScript
//! `Float32Array`s so results match the reference player.

#[cfg(target_os = "android")]
pub mod android_trace;
mod apply;
mod chain;
mod compose;
mod deferred;
mod deform;
mod delaunay;
mod draw_order;
mod effects;
mod expression;
mod geometry;
mod geometry_cache;
mod geometry_frame;
mod glue_cache;
pub use geometry_frame::GeometryFinalizer;
mod grid_keyform;
mod hit;
mod influence;
mod keyform;
mod keyform_coordinates;
mod layers;
mod look;
mod model;
mod motion;
mod overrides;
mod parameter_blend;
mod physics;
mod plan;
mod playback;
mod player;
#[cfg(feature = "parallel")]
pub fn parallel_threads() -> usize {
    rayon::current_num_threads()
}

#[cfg(all(target_os = "android", feature = "parallel"))]
pub fn android_worker_threads() -> &'static [i32] {
    static WORKERS: std::sync::OnceLock<Vec<i32>> = std::sync::OnceLock::new();
    WORKERS.get_or_init(|| {
        unsafe extern "C" {
            fn gettid() -> i32;
        }
        let threads = std::thread::available_parallelism().map_or(1, |count| count.get().min(2));
        let _ = rayon::ThreadPoolBuilder::new()
            .num_threads(threads)
            .thread_name(|index| format!("Puppet geometry {index}"))
            .build_global();
        rayon::broadcast(|_| unsafe { gettid() })
    })
}
mod pose;
mod pose_cache;
mod sound;
mod spatial;
mod viewport;
mod visibility;
mod voice;
mod worker;
pub use worker::{WorkerError, WorkerRuntime};

pub use chain::PhysicsOptions;
pub use effects::{DEFAULT_EYE_BLINK_TIMING, EyeBlinkTiming, SeededRandom};
pub use hit::triangle_contains;
pub use layers::{ColorEffect, LayerPlan, LayerProperties};
pub use look::{
    LOOK_MAXIMUM_SPEED, LOOK_TIME_TO_MAXIMUM_SPEED, LookPoint, advance_look_point,
    clamp_look_target,
};
pub use model::{MaskPlan, MaskSource, Model, PartProperties};
pub use motion::{MotionBlend, sample_discrete_keyframes, sample_keyframes};
pub use overrides::RenderOverride;
pub use parameter_blend::{ParameterBlend, ParameterBlendMode};
pub use physics::PendulumState;
pub use plan::PartPlan;
pub use playback::{
    FiredMotionEvent, PlaybackError, PlaybackHandle, PlaybackOptions, PlaybackState, PlaybackStatus,
};
pub use player::{Completions, Frame, MotionSelection, Player, SoundingMotion};
pub use poffo_format::document::BlendMode;
pub use sound::{MOTION_SOUND_WINDOW, Sound, WavError, decode_wav, motion_sound_window};
pub use spatial::SpatialPartPose;
pub use viewport::{Framing, ViewportFit, fit_framing};
pub use voice::{
    AnalyzeVowelsOptions, VowelAnalysis, VowelWeights, analyze_vowels, estimate_formants,
    measure_voice_level, normalize_vowel_weights,
};
