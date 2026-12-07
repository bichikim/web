use super::*;
use serde_json::{Value as Json, json};

#[derive(Clone, Debug, PartialEq)]
pub(super) struct View {
    pub id: u32,
    pub title: String,
    pub text: String,
    pub choices: Vec<String>,
    pub selected: u8,
    pub cancel: Option<String>,
    pub content: Vec<Json>,
    selectable: Vec<bool>,
}

impl View {
    fn read(table: &Table, selected: u8) -> mlua::Result<Self> {
        let choices: Table = table.raw_get("choices")?;
        let actions: Table = table.raw_get("actions")?;
        let selectable = actions
            .sequence_values::<Table>()
            .map(|action| action?.raw_get("enabled"))
            .collect::<mlua::Result<_>>()?;
        Ok(Self {
            id: table.raw_get("id")?,
            title: table.raw_get("title")?,
            text: table.raw_get("text")?,
            choices: choices.sequence_values().collect::<mlua::Result<_>>()?,
            selected,
            cancel: table.raw_get("cancel")?,
            content: read_content(table.raw_get("content")?)?,
            selectable,
        })
    }
}

fn read_content(nodes: Table) -> mlua::Result<Vec<Json>> {
    nodes
        .sequence_values::<Table>()
        .map(|node| {
            let node = node?;
            let kind = node.raw_get::<String>("kind")?;
            let id = node.raw_get::<u32>("id")?;
            Ok(match kind.as_str() {
                "Text" => json!({"kind": kind, "id": id, "text": node.raw_get::<String>("text")?}),
                "Button" => json!({"kind": kind, "id": id,
                    "label": node.raw_get::<String>("label")?,
                    "index": node.raw_get::<u8>("index")?,
                    "disabled": node.raw_get::<bool>("disabled")?,
                }),
                "Meter" => json!({"kind": kind, "id": id,
                    "label": node.raw_get::<String>("label")?,
                    "value": node.raw_get::<f64>("value")?,
                    "max": node.raw_get::<f64>("max")?,
                }),
                _ => json!({"kind": kind, "id": id, "children": read_content(node.raw_get("children")?)?}),
            })
        })
        .collect()
}

#[derive(Default)]
pub(super) struct Screen {
    source: Option<Table>,
    pub view: Option<View>,
    pub revision: u32,
}

impl GameScript {
    pub(super) fn update_input_focus(&mut self) -> mlua::Result<u32> {
        let id = self.components.screen_focus.call(())?;
        if self.actions.borrow_mut().focus(id) {
            self.devices.borrow_mut().reset_actions();
        }
        Ok(id)
    }

    pub(super) fn sync_screen(&mut self) -> mlua::Result<()> {
        self.update_input_focus()?;
        let (source, selected) = self
            .components
            .screen_view
            .call::<(Option<Table>, u8)>(())?;
        if source != self.screen.source {
            let view = source
                .as_ref()
                .map(|table| View::read(table, selected))
                .transpose()?;
            self.screen.source = source;
            if view != self.screen.view {
                self.screen.view = view;
                self.screen.revision = self.screen.revision.wrapping_add(1);
            }
        } else if let Some(view) = &mut self.screen.view
            && view.selected != selected
        {
            view.selected = selected;
            self.screen.revision = self.screen.revision.wrapping_add(1);
        }
        Ok(())
    }

    #[cfg(any(target_arch = "wasm32", test))]
    pub(crate) fn queue_screen_choice(&mut self, revision: u32, index: u8) {
        if self.is_running()
            && revision == self.screen.revision
            && self.screen.view.as_ref().is_some_and(|view| {
                index > 0 && view.selectable.get(usize::from(index - 1)) == Some(&true)
            })
        {
            self.actions
                .borrow_mut()
                .push(GameInput::Choice { revision, index });
        }
    }
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(module = "/web/screen-events.js")]
    extern "C" {
        #[wasm_bindgen(js_name = publishGameScreen)]
        fn publish_screen(
            revision: u32,
            id: u32,
            title: &str,
            text: &str,
            choices: Vec<String>,
            selected: u8,
            cancel: Option<String>,
            content: &str,
        );
    }

    pub(crate) fn present(script: NonSend<ScriptHandle>, mut last: Local<Option<u32>>) {
        let snapshot = {
            let script = script.borrow();
            let view = script.screen.view.as_ref().filter(|_| script.is_running());
            let revision = view.map(|_| script.screen.revision);
            if *last == revision {
                return;
            }
            *last = revision;
            revision.zip(view.cloned())
        };
        match snapshot {
            Some((revision, view)) => publish_screen(
                revision,
                view.id,
                &view.title,
                &view.text,
                view.choices,
                view.selected,
                view.cancel,
                &Json::Array(view.content).to_string(),
            ),
            None => publish_screen(0, 0, "", "", Vec::new(), 0, None, "[]"),
        }
    }
}

#[cfg(target_arch = "wasm32")]
pub(crate) use web::present as present_screen;
