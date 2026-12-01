use super::*;

#[derive(Default)]
pub(super) struct PreviewStatus {
    pub(super) read: Option<Function>,
    text: String,
}

impl GameScript {
    pub fn enable_frame_metrics(&mut self) {
        self.state.borrow_mut().frame_stats.enable();
        self.preview_status
            .get_or_insert_with(PreviewStatus::default);
    }

    pub(super) fn refresh_preview_status(&mut self) {
        let Some(preview) = &mut self.preview_status else {
            return;
        };
        let Some(read) = &preview.read else { return };
        self.state.borrow_mut().evaluating += 1;
        let result = read.call::<mlua::LuaString>(());
        self.state.borrow_mut().evaluating -= 1;
        if let Ok(value) = result
            && let Ok(text) = value.to_str()
            && text.len() <= 1024
        {
            preview.text = text.to_string();
        } else {
            preview.read = None;
            preview.text = "Luau 미리보기 상태를 읽지 못했습니다.".into();
        }
    }

    pub(crate) fn example_preview(&self) -> String {
        self.preview_status
            .as_ref()
            .map(|preview| preview.text.clone())
            .unwrap_or_default()
    }

    pub fn frame_preview(&self) -> String {
        self.state.borrow().frame_stats.preview()
    }

    pub fn component_preview(&self) -> String {
        let state = self.state.borrow();
        if state.component_runs == 0 {
            return String::new();
        }
        let order = state
            .managed_orders
            .iter()
            .filter(|order| order.parent.is_some())
            .map(|order| order.children.join(" → "))
            .collect::<Vec<_>>()
            .join(" / ");
        let lights = state
            .nodes
            .layout
            .iter()
            .filter(|node| matches!(node.value, NodeValue::PointLight { .. }))
            .count();
        let cameras = state.nodes.layout.len() - lights;
        let nodes = if lights + cameras > 0 {
            format!(" · 조명 {lights} · 카메라 {cameras}")
        } else {
            String::new()
        };
        format!(
            "컴포넌트 실행 {} · 블록 {} · 구독 {} · 자식 순서 {} · 배치 {}/{}{nodes}",
            state.component_runs,
            state.managed.len(),
            state.active_handlers,
            order,
            state
                .managed
                .iter()
                .filter(|id| state.blocks.contains(*id))
                .count(),
            state.managed.len()
        )
    }

    pub fn effect_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "effect 활성 {} · 실행 {} · cleanup {}",
            state.component_effects, state.effect_runs, state.effect_cleanups
        )
    }

    pub fn spawn_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "on_spawn 활성 {} · 실행 {} · cleanup {}",
            state.component_spawns, state.spawn_runs, state.spawn_cleanups
        )
    }

    pub fn memo_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "memo 활성 {} · 계산 {} · 읽기 {}",
            state.component_memos, state.memo_runs, state.memo_reads
        )
    }

    pub fn list_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "목록 {} · 항목 {} · 키 {}",
            state.component_lists, state.list_entries, state.list_keys
        )
    }
}
