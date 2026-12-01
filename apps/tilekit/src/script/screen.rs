use super::*;

#[derive(Clone, Debug, PartialEq)]
pub(super) struct View {
    pub id: u32,
    pub title: String,
    pub text: String,
    pub choices: Vec<String>,
    pub selected: u8,
    pub cancel: Option<String>,
}

impl View {
    fn read(table: &Table) -> mlua::Result<Self> {
        let choices: Table = table.raw_get("choices")?;
        Ok(Self {
            id: table.raw_get("id")?,
            title: table.raw_get("title")?,
            text: table.raw_get("text")?,
            choices: choices.sequence_values().collect::<mlua::Result<_>>()?,
            selected: table.raw_get("selected")?,
            cancel: table.raw_get("cancel")?,
        })
    }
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
        self.actions.focus(id);
        Ok(id)
    }

    pub(super) fn sync_screen(&mut self) -> mlua::Result<()> {
        self.update_input_focus()?;
        let source = self.components.screen_view.call::<Option<Table>>(())?;
        if source != self.screen.source {
            let view = source.as_ref().map(View::read).transpose()?;
            self.screen.source = source;
            if view != self.screen.view {
                self.screen.view = view;
                self.screen.revision = self.screen.revision.wrapping_add(1);
            }
        }
        Ok(())
    }

    #[cfg(any(target_arch = "wasm32", test))]
    pub(crate) fn queue_screen_choice(&mut self, revision: u32, index: u8) {
        if self.is_running()
            && revision == self.screen.revision
            && self
                .screen
                .view
                .as_ref()
                .is_some_and(|view| index > 0 && usize::from(index) <= view.choices.len())
        {
            self.actions.push(GameInput::Choice { revision, index });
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
            ),
            None => publish_screen(0, 0, "", "", Vec::new(), 0, None),
        }
    }
}

#[cfg(target_arch = "wasm32")]
pub(crate) use web::present as present_screen;
