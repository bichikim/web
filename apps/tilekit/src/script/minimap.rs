use super::*;

const SIZE: i32 = 17;
const TILE_COUNT: usize = (SIZE * SIZE) as usize;
pub(super) const INTERRUPT_LIMIT: u32 = 1_500;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MinimapView {
    pub(super) origin: GridCell,
    pub(super) player: GridCell,
    pub(super) tiles: Vec<u8>,
}

#[derive(Default)]
pub(super) struct PreviewMinimap {
    pub(super) read: Option<Function>,
    pub(super) view: Option<MinimapView>,
    source: Option<Table>,
}

impl PreviewMinimap {
    pub(super) fn refresh(&mut self) {
        let Some(read) = &self.read else { return };
        let result = read.call::<Option<Table>>(()).and_then(|source| {
            if source != self.source {
                self.view = source.as_ref().map(MinimapView::from_table).transpose()?;
                self.source = source;
            }
            Ok(())
        });
        if result.is_err() {
            self.view = None;
            self.source = None;
        }
    }
}

impl MinimapView {
    fn from_table(table: &Table) -> mlua::Result<Self> {
        blocks::plain_record(table, &["origin", "player", "tiles"])?;
        let origin = blocks::cell(table.raw_get("origin")?)?;
        let player = blocks::cell(table.raw_get("player")?)?;
        let tiles: Table = table.raw_get("tiles")?;
        components::dense(&tiles, TILE_COUNT)?;
        let tiles = tiles
            .sequence_values::<u8>()
            .collect::<mlua::Result<Vec<_>>>()?;
        if tiles.len() != TILE_COUNT
            || tiles.iter().any(|&tile| tile > 5)
            || !(0..SIZE).contains(&(player.x - origin.x))
            || !(0..SIZE).contains(&(player.z - origin.z))
        {
            return Err(mlua::Error::runtime("미니맵 데이터가 유효하지 않습니다."));
        }
        Ok(Self {
            origin,
            player,
            tiles,
        })
    }
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(module = "/web/screen-events.js")]
    extern "C" {
        #[wasm_bindgen(js_name = publishMinimap)]
        fn publish_minimap(left: i32, top: i32, x: i32, z: i32, tiles: &[u8]);
    }

    pub(crate) fn present(script: NonSend<ScriptHandle>, mut last: Local<Option<MinimapView>>) {
        let snapshot = {
            let script = script.borrow();
            let view = script
                .preview_status
                .as_ref()
                .and_then(|preview| preview.minimap.view.as_ref())
                .filter(|_| script.is_running());
            if last.as_ref() == view {
                return;
            }
            view.cloned()
        };
        if let Some(view) = &snapshot {
            publish_minimap(
                view.origin.x,
                view.origin.z,
                view.player.x,
                view.player.z,
                &view.tiles,
            );
        } else {
            publish_minimap(0, 0, 0, 0, &[]);
        }
        *last = snapshot;
    }
}

#[cfg(target_arch = "wasm32")]
pub(crate) use web::present;
