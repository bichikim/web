use std::collections::VecDeque;

use bevy::prelude::*;

use crate::{report_error, script::ScriptHandle};

const MAX_QUEUED_ACTIONS: usize = 16;

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Action {
    Up,
    Down,
    Left,
    Right,
    Interact,
    Cancel,
}

impl Action {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Up => "up",
            Self::Down => "down",
            Self::Left => "left",
            Self::Right => "right",
            Self::Interact => "interact",
            Self::Cancel => "cancel",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum GameInput {
    Action(Action),
    #[cfg(any(target_arch = "wasm32", test))]
    Choice {
        revision: u32,
        index: u8,
    },
}

#[derive(Default)]
pub(crate) struct Actions {
    queued: VecDeque<GameInput>,
    held: Vec<KeyCode>,
    screen: u32,
}

impl Actions {
    pub(crate) fn push(&mut self, input: GameInput) {
        if self.queued.len() < MAX_QUEUED_ACTIONS {
            self.queued.push_back(input);
        }
    }

    pub(crate) fn focus(&mut self, screen: u32) {
        if self.screen != screen {
            self.clear();
            self.screen = screen;
        }
    }

    pub(crate) fn set_movement_key(&mut self, key: KeyCode, pressed: bool) {
        let Some(action) = movement_action(key) else {
            return;
        };
        if pressed {
            if !self.held.contains(&key) {
                self.held.push(key);
                self.push(GameInput::Action(action));
            }
        } else {
            self.held.retain(|held| *held != key);
        }
    }

    fn repeated_action(&self) -> Option<GameInput> {
        if self.screen != 0 {
            return None;
        }
        self.held
            .last()
            .copied()
            .and_then(movement_action)
            .map(GameInput::Action)
    }

    pub(crate) fn has_pending(&self) -> bool {
        !self.queued.is_empty() || self.repeated_action().is_some()
    }

    pub(crate) fn next(&mut self) -> Option<GameInput> {
        self.queued.pop_front().or_else(|| self.repeated_action())
    }

    pub(crate) fn clear(&mut self) {
        self.held.clear();
        self.queued.clear();
    }
}

fn movement_action(key: KeyCode) -> Option<Action> {
    Some(match key {
        KeyCode::ArrowUp | KeyCode::KeyW => Action::Up,
        KeyCode::ArrowDown | KeyCode::KeyS => Action::Down,
        KeyCode::ArrowLeft | KeyCode::KeyA => Action::Left,
        KeyCode::ArrowRight | KeyCode::KeyD => Action::Right,
        _ => return None,
    })
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn movement_key(code: &str) -> Option<KeyCode> {
    Some(match code {
        "ArrowUp" => KeyCode::ArrowUp,
        "ArrowDown" => KeyCode::ArrowDown,
        "ArrowLeft" => KeyCode::ArrowLeft,
        "ArrowRight" => KeyCode::ArrowRight,
        "KeyW" => KeyCode::KeyW,
        "KeyS" => KeyCode::KeyS,
        "KeyA" => KeyCode::KeyA,
        "KeyD" => KeyCode::KeyD,
        _ => return None,
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn keyboard(
    mut keys: MessageReader<bevy::input::keyboard::KeyboardInput>,
    mut focus_lost: MessageReader<bevy::input::keyboard::KeyboardFocusLost>,
    primary: Query<Entity, With<bevy::window::PrimaryWindow>>,
    script: NonSend<ScriptHandle>,
) {
    let mut script = script.borrow_mut();
    let window = primary.single().ok();
    if !focus_lost.is_empty() || window.is_none() {
        focus_lost.clear();
        keys.clear();
        script.clear_input();
        return;
    }
    for key in keys.read() {
        if window != Some(key.window) || key.repeat {
            continue;
        }
        if movement_action(key.key_code).is_some() {
            script.set_movement_key(key.key_code, key.state.is_pressed());
            continue;
        }
        if !key.state.is_pressed() {
            continue;
        }
        let action = match key.key_code {
            KeyCode::Enter | KeyCode::KeyE | KeyCode::Space => Action::Interact,
            KeyCode::Escape => Action::Cancel,
            _ => continue,
        };
        script.queue_action(action);
    }
}

pub(crate) fn dispatch(script: NonSend<ScriptHandle>) {
    if let Err(error) = script.borrow_mut().dispatch_next_action() {
        report_error(&error);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn held_direction_uses_the_newest_physical_key_then_falls_back() {
        use GameInput::Action as Press;
        let mut input = Actions::default();
        input.set_movement_key(KeyCode::KeyW, true);
        assert_eq!(input.next(), Some(Press(Action::Up)));
        input.set_movement_key(KeyCode::ArrowUp, true);
        assert_eq!(input.next(), Some(Press(Action::Up)));
        input.set_movement_key(KeyCode::KeyD, true);
        assert_eq!(input.next(), Some(Press(Action::Right)));
        input.set_movement_key(KeyCode::KeyW, true);
        assert_eq!(input.next(), Some(Press(Action::Right)));
        input.set_movement_key(KeyCode::KeyD, false);
        input.set_movement_key(KeyCode::ArrowUp, false);
        assert_eq!(input.next(), Some(Press(Action::Up)));
        input.clear();
        assert_eq!(input.next(), None);
    }
}
