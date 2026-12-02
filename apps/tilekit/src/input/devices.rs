use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::rc::Rc;

use mlua::{Lua, Table};

use super::{Actions, GameInput};

const MAX_EVENTS: usize = 128;

#[derive(Default, PartialEq, Clone, Copy)]
pub(crate) struct Button {
    pub(super) pressed: bool,
    pub(super) value: f64,
}

struct Pad {
    mapping: &'static str,
    buttons: BTreeMap<u16, Button>,
    axes: BTreeMap<u16, f64>,
}

pub(crate) enum Event {
    Key(String, bool),
    Button(u32, u16, Button, bool),
    Axis(u32, u16, f64),
    Connected(u32, &'static str),
    Disconnected(u32),
    Reset,
}

impl Event {
    pub(crate) fn into_table(self, lua: &Lua) -> mlua::Result<Table> {
        let event = lua.create_table()?;
        let kind = match self {
            Self::Key(code, pressed) => {
                event.raw_set("device", "keyboard")?;
                event.raw_set("code", code)?;
                event.raw_set("pressed", pressed)?;
                "key"
            }
            Self::Button(id, index, state, pressed_changed) => {
                pad_fields(&event, id)?;
                event.raw_set("index", index)?;
                event.raw_set("pressed", state.pressed)?;
                event.raw_set("pressed_changed", pressed_changed)?;
                event.raw_set("value", state.value)?;
                "button"
            }
            Self::Axis(id, index, value) => {
                pad_fields(&event, id)?;
                event.raw_set("index", index)?;
                event.raw_set("value", value)?;
                "axis"
            }
            Self::Connected(id, mapping) => {
                pad_fields(&event, id)?;
                event.raw_set("mapping", mapping)?;
                "connected"
            }
            Self::Disconnected(id) => {
                pad_fields(&event, id)?;
                "disconnected"
            }
            Self::Reset => "reset",
        };
        event.raw_set("kind", kind)?;
        event.set_readonly(true);
        Ok(event)
    }
}

fn pad_fields(event: &Table, id: u32) -> mlua::Result<()> {
    event.raw_set("device", "gamepad")?;
    event.raw_set("id", id)
}

#[derive(Default)]
pub(crate) struct Devices {
    keys: BTreeSet<String>,
    pads: BTreeMap<u32, Pad>,
    events: VecDeque<Event>,
}

impl Devices {
    fn push(&mut self, event: Event) {
        if self.events.len() == MAX_EVENTS {
            // A partial history can leave a script holding a button that has already been released.
            self.events.clear();
            self.events.push_back(Event::Reset);
        }
        self.events.push_back(event);
    }

    pub(crate) fn key(&mut self, code: String, pressed: bool) {
        let changed = if pressed {
            self.keys.insert(code.clone())
        } else {
            self.keys.remove(&code)
        };
        if changed {
            self.push(Event::Key(code, pressed));
        }
    }

    pub(super) fn connect(&mut self, id: u32, mapping: &'static str) {
        if let std::collections::btree_map::Entry::Vacant(entry) = self.pads.entry(id) {
            entry.insert(Pad {
                mapping,
                buttons: BTreeMap::new(),
                axes: BTreeMap::new(),
            });
            self.push(Event::Connected(id, mapping));
        }
    }

    pub(super) fn disconnect(&mut self, id: u32) {
        if self.pads.remove(&id).is_some() {
            self.push(Event::Disconnected(id));
        }
    }

    #[cfg(target_arch = "wasm32")]
    pub(super) fn keep_pads(&mut self, ids: &[u32]) {
        let missing: Vec<_> = self
            .pads
            .keys()
            .copied()
            .filter(|id| !ids.contains(id))
            .collect();
        for id in missing {
            self.disconnect(id);
        }
    }

    pub(super) fn button(&mut self, id: u32, index: u16, mut state: Button) {
        let Some(pad) = self.pads.get_mut(&id) else {
            return;
        };
        if !state.value.is_finite() {
            return;
        }
        state.value = state.value.clamp(0.0, 1.0);
        let previous = pad.buttons.get(&index).copied().unwrap_or_default();
        if previous != state {
            pad.buttons.insert(index, state);
            self.push(Event::Button(
                id,
                index,
                state,
                previous.pressed != state.pressed,
            ));
        }
    }

    pub(super) fn axis(&mut self, id: u32, index: u16, value: f64) {
        let Some(pad) = self.pads.get_mut(&id) else {
            return;
        };
        if !value.is_finite() {
            return;
        }
        let value = value.clamp(-1.0, 1.0);
        let previous = pad.axes.get(&index).copied().unwrap_or(0.0);
        if previous != value {
            pad.axes.insert(index, value);
            self.push(Event::Axis(id, index, value));
        }
    }

    pub(crate) fn reset(&mut self) {
        self.keys.clear();
        self.events.clear();
        self.events.push_back(Event::Reset);
    }

    pub(crate) fn reset_actions(&mut self) {
        self.events.push_front(Event::Reset);
    }

    pub(crate) fn has_events(&self) -> bool {
        !self.events.is_empty()
    }

    pub(crate) fn take_events(&mut self) -> VecDeque<Event> {
        std::mem::take(&mut self.events)
    }
}

fn action_name(action: &str) -> mlua::Result<()> {
    if !action.is_empty() && action.len() <= 64 {
        Ok(())
    } else {
        Err(mlua::Error::runtime("행동 이름은 1~64바이트여야 합니다."))
    }
}

pub(crate) fn install(
    lua: &Lua,
    engine: &Table,
    devices: &Rc<RefCell<Devices>>,
    actions: &Rc<RefCell<Actions>>,
    check_write: impl Fn() -> mlua::Result<()> + Clone + 'static,
) -> mlua::Result<()> {
    let api = lua.create_table()?;
    let state = devices.clone();
    api.set(
        "key",
        lua.create_function(move |_, code: String| Ok(state.borrow().keys.contains(&code)))?,
    )?;
    let state = devices.clone();
    api.set(
        "button",
        lua.create_function(move |_, (id, index): (u32, u16)| {
            let state = state.borrow();
            let button = state
                .pads
                .get(&id)
                .and_then(|pad| pad.buttons.get(&index))
                .copied()
                .unwrap_or_default();
            Ok((button.pressed, button.value))
        })?,
    )?;
    let state = devices.clone();
    api.set(
        "axis",
        lua.create_function(move |_, (id, index): (u32, u16)| {
            let state = state.borrow();
            Ok(state
                .pads
                .get(&id)
                .and_then(|pad| pad.axes.get(&index))
                .copied()
                .unwrap_or(0.0))
        })?,
    )?;
    let state = devices.clone();
    api.set(
        "gamepads",
        lua.create_function(move |lua, ()| {
            let state = state.borrow();
            let pads = lua.create_table_with_capacity(state.pads.len(), 0)?;
            for (index, (id, pad)) in state.pads.iter().enumerate() {
                let info = lua.create_table()?;
                info.raw_set("id", *id)?;
                info.raw_set("mapping", pad.mapping)?;
                info.set_readonly(true);
                pads.raw_set(index + 1, info)?;
            }
            pads.set_readonly(true);
            Ok(pads)
        })?,
    )?;
    let queue = actions.clone();
    let check_queue = check_write.clone();
    api.set(
        "queue_action",
        lua.create_function(move |_, name: String| {
            check_queue()?;
            action_name(&name)?;
            queue.borrow_mut().push(GameInput::Named(name));
            Ok(())
        })?,
    )?;
    let queue = actions.clone();
    api.set(
        "hold_action",
        lua.create_function(move |_, name: Option<String>| {
            check_write()?;
            if let Some(name) = &name {
                action_name(name)?;
            }
            queue.borrow_mut().hold(name);
            Ok(())
        })?,
    )?;
    api.set_readonly(true);
    engine.set("input", api)
}
