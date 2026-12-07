use super::*;
use std::fmt::Write;

const TRACE_DEPTH: usize = 48;
const MESSAGE: &str = "스크립트 실행 예산을 초과했습니다.";

pub(super) fn exceeded(
    lua: &Lua,
    state: &RefCell<HostState>,
    spent: u32,
    limit: u32,
) -> mlua::Error {
    let Ok(state) = state.try_borrow() else {
        return mlua::Error::runtime(MESSAGE);
    };
    let blocks = state.blocks.len();
    let phase = state.phase;
    let Some(chunks) = state
        .preview_chunks
        .or((phase == Phase::Loading).then_some(0))
    else {
        return mlua::Error::runtime(MESSAGE);
    };
    drop(state);

    let frames: Vec<_> = (0..TRACE_DEPTH)
        .map_while(|level| lua.inspect_stack(level, Frame::capture))
        .flatten()
        .collect();
    let context = frames
        .iter()
        .find_map(Frame::callback)
        .unwrap_or(match phase {
            Phase::Loading => "모듈 로딩",
            Phase::Starting => "게임 시작",
            Phase::Stopping => "종료 정리",
            _ => "프레임 실행",
        });
    let mut message = String::from(MESSAGE);
    if let Some(first) = frames.iter().position(|frame| !frame.internal()) {
        let callback = frames[first..]
            .iter()
            .take_while(|frame| !frame.internal())
            .last()
            .expect("first is a game frame");
        let _ = write!(message, "\n콜백 {context} · {}", callback.file);
        if let Some(line) = callback.definition {
            let _ = write!(message, ":{line}");
        }
    } else {
        let _ = write!(message, "\n실행 구간 {context}");
    }
    if let Some(frame) = frames.first() {
        let _ = write!(message, "\n중단 위치 {}", frame.file);
        if let Some(line) = frame.line {
            let _ = write!(message, ":{line}");
        }
        if let Some(name) = &frame.name {
            let _ = write!(message, " ({name})");
        }
    }
    let _ = write!(
        message,
        "\nVM 검사 {spent} / {limit}회 · 배치 블록 {blocks}개 · 마운트 청크 {chunks}개"
    );
    mlua::Error::runtime(message)
}

struct Frame {
    file: String,
    name: Option<String>,
    line: Option<usize>,
    definition: Option<usize>,
}

impl Frame {
    fn capture(debug: &mlua::debug::Debug<'_>) -> Option<Self> {
        let source = debug.source();
        if source.what == "C" {
            return None;
        }
        Some(Self {
            file: source.source?.trim_start_matches(['@', '=']).to_owned(),
            name: debug
                .names()
                .name
                .map(|name| name.chars().take(96).collect()),
            line: debug.current_line(),
            definition: source.line_defined,
        })
    }

    fn internal(&self) -> bool {
        self.file.starts_with("tilekit/")
    }

    fn callback(&self) -> Option<&'static str> {
        match (self.file.as_str(), self.name.as_deref()) {
            ("tilekit/dispatch.luau", _) => Some("on_click"),
            ("tilekit/components.luau", Some("dispatch_action")) => Some("on_action"),
            ("tilekit/components.luau", Some("dispatch_input")) => Some("on_input"),
            ("tilekit/components.luau", Some("run_effect")) => Some("create_effect"),
            ("tilekit/components.luau", Some("evaluate")) => Some("반응성 계산"),
            ("tilekit/components.luau", Some("cleanup")) => Some("on_cleanup"),
            ("tilekit/components/chunk-grid.luau", Some("build_chunk")) => Some("ChunkGrid.build"),
            ("tilekit/components/tree.luau", Some("interact")) => Some("on_interact"),
            ("tilekit/components/tree.luau", Some("dispatch_blocked")) => Some("on_blocked"),
            ("tilekit/components/tree.luau", Some("visit")) => Some("컴포넌트 배치"),
            ("tilekit/components/screen.luau", Some("choose" | "dispatch")) => Some("Screen 입력"),
            _ => None,
        }
    }
}
