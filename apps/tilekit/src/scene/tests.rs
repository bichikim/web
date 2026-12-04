use super::*;
use crate::script::GameScript;

#[path = "tests/frames.rs"]
mod frames;

#[path = "tests/input.rs"]
#[cfg(not(target_arch = "wasm32"))]
mod input;

#[path = "tests/rendering.rs"]
mod rendering;

#[path = "tests/placement.rs"]
mod placement;

#[path = "tests/components.rs"]
mod components;

#[path = "tests/properties.rs"]
mod properties;

#[path = "tests/sound.rs"]
mod sound;

#[path = "tests/mesh.rs"]
mod mesh;
