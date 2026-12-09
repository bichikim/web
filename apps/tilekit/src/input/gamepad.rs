use bevy::prelude::*;

use crate::script::ScriptHandle;

use super::devices::Button;

#[cfg(target_arch = "wasm32")]
thread_local! {
    static SUSPENDED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn suspend(suspended: bool) {
    SUSPENDED.set(suspended);
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn poll(script: NonSend<ScriptHandle>) {
    use wasm_bindgen::JsCast;
    use web_sys::{Gamepad, GamepadButton, GamepadMappingType};

    if SUSPENDED.get() {
        return;
    }
    let Some(window) = web_sys::window() else {
        return;
    };
    let script = script.borrow();
    if !script.is_running() {
        return;
    }
    let mut devices = script.input_devices().borrow_mut();
    let Ok(pads) = window.navigator().get_gamepads() else {
        devices.keep_pads(&[]);
        return;
    };
    let mut ids = Vec::new();
    for pad in pads
        .iter()
        .filter_map(|pad| pad.dyn_into::<Gamepad>().ok())
        .filter(Gamepad::connected)
    {
        let id = pad.index();
        ids.push(id);
        let mapping = if pad.mapping() == GamepadMappingType::Standard {
            "standard"
        } else {
            "raw"
        };
        devices.connect(id, mapping);
        for (index, button) in pad.buttons().iter().enumerate() {
            if let (Ok(index), Ok(button)) =
                (u16::try_from(index), button.dyn_into::<GamepadButton>())
            {
                devices.button(
                    id,
                    index,
                    Button {
                        pressed: button.pressed(),
                        value: button.value(),
                    },
                );
            }
        }
        for (index, axis) in pad.axes().iter().enumerate() {
            if let (Ok(index), Some(value)) = (u16::try_from(index), axis.as_f64()) {
                devices.axis(id, index, value);
            }
        }
    }
    devices.keep_pads(&ids);
}

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use bevy::input::gamepad::{Gamepad, GamepadAxis, GamepadButton, RawGamepadEvent};

    use super::*;

    pub(crate) fn poll(
        mut events: MessageReader<RawGamepadEvent>,
        connected: Query<Entity, Added<Gamepad>>,
        script: NonSend<ScriptHandle>,
    ) {
        let script = script.borrow();
        if !script.is_running() {
            events.clear();
            return;
        }
        let mut devices = script.input_devices().borrow_mut();
        // Gilrs reports pads already connected at startup through the Gamepad component.
        for pad in &connected {
            devices.connect(pad.index().index(), "standard");
        }
        for event in events.read() {
            match event {
                RawGamepadEvent::Connection(event) => {
                    let id = event.gamepad.index().index();
                    if event.connected() {
                        devices.connect(id, "standard");
                    } else {
                        devices.disconnect(id);
                    }
                }
                RawGamepadEvent::Button(event) => devices.button(
                    event.gamepad.index().index(),
                    button_index(event.button),
                    Button {
                        pressed: event.value >= 0.5,
                        value: f64::from(event.value),
                    },
                ),
                RawGamepadEvent::Axis(event) => {
                    let (index, direction) = axis_index(event.axis);
                    devices.axis(
                        event.gamepad.index().index(),
                        index,
                        f64::from(event.value) * direction,
                    );
                }
            }
        }
    }

    fn button_index(button: GamepadButton) -> u16 {
        match button {
            GamepadButton::South => 0,
            GamepadButton::East => 1,
            GamepadButton::West => 2,
            GamepadButton::North => 3,
            GamepadButton::LeftTrigger => 4,
            GamepadButton::RightTrigger => 5,
            GamepadButton::LeftTrigger2 => 6,
            GamepadButton::RightTrigger2 => 7,
            GamepadButton::Select => 8,
            GamepadButton::Start => 9,
            GamepadButton::LeftThumb => 10,
            GamepadButton::RightThumb => 11,
            GamepadButton::DPadUp => 12,
            GamepadButton::DPadDown => 13,
            GamepadButton::DPadLeft => 14,
            GamepadButton::DPadRight => 15,
            GamepadButton::Mode => 16,
            GamepadButton::C => 17,
            GamepadButton::Z => 18,
            GamepadButton::Other(index) => 19 + u16::from(index),
        }
    }

    fn axis_index(axis: GamepadAxis) -> (u16, f64) {
        match axis {
            GamepadAxis::LeftStickX => (0, 1.0),
            GamepadAxis::LeftStickY => (1, -1.0),
            GamepadAxis::RightStickX => (2, 1.0),
            GamepadAxis::RightStickY => (3, -1.0),
            GamepadAxis::LeftZ => (4, 1.0),
            GamepadAxis::RightZ => (5, 1.0),
            GamepadAxis::Other(index) => (6 + u16::from(index), 1.0),
        }
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::poll;

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use bevy::input::gamepad::{
        Gamepad, GamepadAxis, GamepadButton, GamepadConnection, GamepadConnectionEvent,
        RawGamepadAxisChangedEvent, RawGamepadButtonChangedEvent, RawGamepadEvent,
    };

    use super::*;
    use crate::script::GameScript;

    #[test]
    fn native_pad_events_reach_luau_with_standard_indices_and_clear_on_disconnect() {
        let mut script = GameScript::new(
            r#"return function()
                local status = ""
                engine.on_input(function(event)
                    if event.kind == "button" then
                        local pressed, value = engine.input.button(event.id, event.index)
                        status = event.index .. ":" .. (if pressed then "pressed" else "released") .. ":" .. value
                    elseif event.kind == "axis" then
                        status ..= "/" .. event.index .. ":" .. engine.input.axis(event.id, event.index)
                    elseif event.kind == "connected" then
                        status = "connected/" .. #engine.input.gamepads()
                    elseif event.kind == "disconnected" then
                        status = "disconnected/" .. #engine.input.gamepads()
                    end
                end)
                return nil, function() return status end
            end"#
            .into(),
        )
        .unwrap();
        script.enable_frame_metrics();
        script.start_layout().unwrap();
        let script = ScriptHandle::new(std::cell::RefCell::new(script));
        let mut app = App::new();
        app.insert_non_send(script.clone())
            .add_message::<RawGamepadEvent>()
            .add_systems(Update, (poll, super::super::dispatch).chain());
        let pad = app.world_mut().spawn(Gamepad::default()).id();
        app.world_mut()
            .write_message(RawGamepadEvent::Button(RawGamepadButtonChangedEvent::new(
                pad,
                GamepadButton::South,
                1.0,
            )));
        app.world_mut()
            .write_message(RawGamepadEvent::Axis(RawGamepadAxisChangedEvent::new(
                pad,
                GamepadAxis::LeftStickY,
                0.75,
            )));
        app.update();
        script.borrow_mut().flush_frame().unwrap();
        assert_eq!(script.borrow().example_preview(), "0:pressed:1/1:-0.75");

        app.world_mut()
            .write_message(RawGamepadEvent::Connection(GamepadConnectionEvent::new(
                pad,
                GamepadConnection::Disconnected,
            )));
        app.update();
        script.borrow_mut().flush_frame().unwrap();
        assert_eq!(script.borrow().example_preview(), "disconnected/0");

        app.world_mut()
            .write_message(RawGamepadEvent::Connection(GamepadConnectionEvent::new(
                pad,
                GamepadConnection::Connected {
                    name: "pad".into(),
                    vendor_id: None,
                    product_id: None,
                },
            )));
        app.update();
        script.borrow_mut().flush_frame().unwrap();
        assert_eq!(script.borrow().example_preview(), "connected/1");
    }
}
