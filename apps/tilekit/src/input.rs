#[path = "input/devices.rs"]
pub(crate) mod devices;
#[path = "input/gamepad.rs"]
mod gamepad;
pub(crate) use gamepad::poll as gamepads;
#[cfg(target_arch = "wasm32")]
pub(crate) use gamepad::suspend as suspend_gamepad;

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

#[cfg(any(target_arch = "wasm32", test))]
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

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum GameInput {
    #[cfg(any(target_arch = "wasm32", test))]
    Action(Action),
    Named(String),
    #[cfg(any(target_arch = "wasm32", test))]
    Choice {
        revision: u32,
        index: u8,
    },
}

#[derive(Default)]
pub(crate) struct Actions {
    queued: VecDeque<GameInput>,
    #[cfg(test)]
    held: Vec<KeyCode>,
    held_action: Option<String>,
    screen: u32,
}

impl Actions {
    pub(crate) fn push(&mut self, input: GameInput) {
        if self.queued.len() < MAX_QUEUED_ACTIONS {
            self.queued.push_back(input);
        }
    }

    pub(crate) fn focus(&mut self, screen: u32) -> bool {
        if self.screen != screen {
            self.clear();
            self.screen = screen;
            return true;
        }
        false
    }

    #[cfg(test)]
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

    pub(crate) fn hold(&mut self, action: Option<String>) {
        if self.screen == 0 {
            self.held_action = action;
        }
    }

    fn repeated_action(&self) -> Option<GameInput> {
        if self.screen != 0 {
            return None;
        }
        if let Some(action) = &self.held_action {
            return Some(GameInput::Named(action.clone()));
        }
        #[cfg(test)]
        return self
            .held
            .last()
            .copied()
            .and_then(movement_action)
            .map(GameInput::Action);
        #[cfg(not(test))]
        None
    }

    pub(crate) fn has_pending(&self) -> bool {
        let held = self.held_action.is_some();
        #[cfg(test)]
        let held = held || !self.held.is_empty();
        !self.queued.is_empty() || (self.screen == 0 && held)
    }

    pub(crate) fn next(&mut self) -> Option<GameInput> {
        self.queued.pop_front().or_else(|| self.repeated_action())
    }

    pub(crate) fn clear(&mut self) {
        #[cfg(test)]
        self.held.clear();
        self.held_action = None;
        self.queued.clear();
    }
}

#[cfg(test)]
fn movement_action(key: KeyCode) -> Option<Action> {
    Some(match key {
        KeyCode::ArrowUp | KeyCode::KeyW => Action::Up,
        KeyCode::ArrowDown | KeyCode::KeyS => Action::Down,
        KeyCode::ArrowLeft | KeyCode::KeyA => Action::Left,
        KeyCode::ArrowRight | KeyCode::KeyD => Action::Right,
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
        let code = format!("{:?}", key.key_code);
        script.set_input_key(code, key.state.is_pressed());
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
