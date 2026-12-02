use super::*;
use mlua::Value;

const PANEL_LIMIT: usize = 8;
const ITEM_LIMIT: usize = 8;

#[derive(Clone, Debug, PartialEq)]
struct Meter {
    value: f64,
    max: f64,
}

#[derive(Clone, Debug, PartialEq)]
struct Item {
    label: String,
    text: Option<String>,
    icon: Option<String>,
    meter: Option<Meter>,
}

#[derive(Clone, Debug, PartialEq)]
struct Panel {
    anchor: String,
    items: Vec<Item>,
}

#[derive(Default)]
pub(super) struct Hud {
    panels: BTreeMap<u32, Panel>,
    next_id: u32,
    revision: u64,
    #[cfg(target_arch = "wasm32")]
    published_revision: Option<u64>,
}

impl Hud {
    fn update(&mut self, id: u32, panel: Option<Panel>) -> mlua::Result<()> {
        if self.panels.get(&id) == panel.as_ref() {
            return Ok(());
        }
        if let Some(panel) = panel {
            if !self.panels.contains_key(&id) && self.panels.len() >= PANEL_LIMIT {
                return Err(mlua::Error::runtime(
                    "HUD는 최대 8개까지 표시할 수 있습니다.",
                ));
            }
            self.panels.insert(id, panel);
        } else {
            self.panels.remove(&id);
        }
        self.revision = self.revision.wrapping_add(1);
        Ok(())
    }
}

impl Panel {
    fn read(table: &Table) -> mlua::Result<Self> {
        blocks::plain_record(table, &["anchor", "items"])?;
        let anchor: String = table.raw_get("anchor")?;
        if !matches!(
            anchor.as_str(),
            "top_left" | "top_right" | "bottom_left" | "bottom_right"
        ) {
            return Err(mlua::Error::runtime(
                "HUD의 anchor에는 화면 모서리를 지정하세요.",
            ));
        }
        let items: Table = table.raw_get("items")?;
        components::dense(&items, ITEM_LIMIT)?;
        let items = items
            .sequence_values::<Table>()
            .map(|item| Item::read(&item?))
            .collect::<mlua::Result<_>>()?;
        Ok(Self { anchor, items })
    }
}

impl Item {
    fn read(table: &Table) -> mlua::Result<Self> {
        blocks::plain_record(table, &["label", "text", "icon", "value", "max"])?;
        let label = text(table, "label", 64)?
            .filter(|label| !label.trim().is_empty())
            .ok_or_else(|| mlua::Error::runtime("HUD 항목에 label을 지정하세요."))?;
        let meter = match (table.raw_get("value")?, table.raw_get("max")?) {
            (Value::Nil, Value::Nil) => None,
            (value, max) => {
                let error = || {
                    mlua::Error::runtime(
                        "HUD 게이지에는 0 ≤ value ≤ max인 유한한 숫자와 양수 max가 필요합니다.",
                    )
                };
                let value = number(value).ok_or_else(error)?;
                let max = number(max).filter(|max| *max > 0.0).ok_or_else(error)?;
                if !(0.0..=max).contains(&value) {
                    return Err(error());
                }
                Some(Meter { value, max })
            }
        };
        Ok(Self {
            label,
            icon: text(table, "icon", 32)?,
            text: text(table, "text", 256)?,
            meter,
        })
    }
}

fn text(table: &Table, field: &str, limit: usize) -> mlua::Result<Option<String>> {
    match table.raw_get(field)? {
        Value::Nil => Ok(None),
        Value::String(value) if value.as_bytes().len() <= limit => {
            Ok(Some(value.to_str()?.to_owned()))
        }
        _ => Err(mlua::Error::runtime(format!(
            "HUD의 {field}은 최대 {limit}바이트 문자열이어야 합니다."
        ))),
    }
}

fn number(value: Value) -> Option<f64> {
    match value {
        Value::Integer(value) => Some(value as f64),
        Value::Number(value) if value.is_finite() => Some(value),
        _ => None,
    }
}

pub(super) fn install(lua: &Lua, host: &Table, state: &Rc<RefCell<HostState>>) -> mlua::Result<()> {
    let state = state.clone();
    host.set(
        "create_hud_panel",
        lua.create_function(move |lua, ()| {
            let id = {
                let mut state = state.borrow_mut();
                state.hud.next_id = state
                    .hud
                    .next_id
                    .checked_add(1)
                    .ok_or_else(|| mlua::Error::runtime("HUD ID 한도를 초과했습니다."))?;
                state.hud.next_id
            };
            let state = state.clone();
            lua.create_function(move |_, panel: Option<Table>| {
                let panel = panel.as_ref().map(Panel::read).transpose()?;
                state.borrow_mut().hud.update(id, panel)
            })
        })?,
    )
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use serde_json::json;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(module = "/web/screen-events.js")]
    extern "C" {
        #[wasm_bindgen(js_name = publishHud)]
        fn publish_hud(data: &str);
    }

    pub(crate) fn present(script: NonSend<ScriptHandle>, mut last_visible: Local<bool>) {
        let data = {
            let game = script.borrow();
            let mut state = game.state.borrow_mut();
            let running = state.phase == Phase::Running;
            let hud = &mut state.hud;
            let visible = running && !hud.panels.is_empty();
            let revision = visible.then_some(hud.revision);
            if *last_visible == visible
                && (revision.is_none() || hud.published_revision == revision)
            {
                return;
            }
            *last_visible = visible;
            hud.published_revision = revision;
            if visible {
                let panels: Vec<_> = hud.panels.iter().map(|(id, panel)| {
                    let items: Vec<_> = panel.items.iter().map(|item| json!({
                        "label": item.label, "icon": item.icon, "text": item.text,
                        "meter": item.meter.as_ref().map(|meter| json!({"value": meter.value, "max": meter.max})),
                    })).collect();
                    json!({"id": id, "anchor": panel.anchor, "items": items})
                }).collect();
                serde_json::Value::Array(panels).to_string()
            } else {
                "[]".into()
            }
        };
        publish_hud(&data);
    }
}

#[cfg(target_arch = "wasm32")]
pub(crate) use web::present as present_hud;

#[cfg(test)]
#[path = "tests/hud.rs"]
mod tests;
