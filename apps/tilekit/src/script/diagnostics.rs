use super::*;

#[derive(Default)]
pub(super) struct PreviewStatus {
    pub(super) read: Option<Function>,
    pub(super) minimap: minimap::PreviewMinimap,
    pub(super) unsaved: Option<Function>,
    text: String,
}

impl GameScript {
    pub fn enable_frame_metrics(&mut self) {
        let mut state = self.state.borrow_mut();
        state.frame_stats.enable();
        state.preview_chunks.get_or_insert(0);
        self.preview_status
            .get_or_insert_with(PreviewStatus::default);
    }

    pub(super) fn refresh_preview_status(&mut self) {
        let Some(preview) = &mut self.preview_status else {
            return;
        };
        if preview.read.is_none() && preview.minimap.read.is_none() {
            return;
        }
        self.state.borrow_mut().evaluating += 1;
        if let Some(read) = &preview.read {
            let result = read.call::<mlua::LuaString>(());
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
        // Leave the optional preview for a later frame when the game uses its budget.
        let limit = self.interrupt_limit.get();
        let used = self.interrupts.get();
        if preview.minimap.read.is_some() && limit.saturating_sub(used) >= minimap::INTERRUPT_LIMIT
        {
            self.interrupt_limit.set(used + minimap::INTERRUPT_LIMIT);
            preview.minimap.refresh();
            self.interrupt_limit.set(limit);
        }
        self.state.borrow_mut().evaluating -= 1;
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) fn example_preview(&self) -> String {
        self.preview_status
            .as_ref()
            .map(|preview| preview.text.clone())
            .unwrap_or_default()
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) fn preview_has_unsaved_changes(&self) -> Result<bool, String> {
        let Some(read) = self
            .preview_status
            .as_ref()
            .and_then(|preview| preview.unsaved.as_ref())
        else {
            return Ok(false);
        };
        let interrupts = self.interrupts.replace(0);
        let limit = self.interrupt_limit.replace(1_500);
        self.state.borrow_mut().evaluating += 1;
        let result = read.call::<mlua::Value>(());
        self.state.borrow_mut().evaluating -= 1;
        self.interrupt_limit.set(limit);
        self.interrupts.set(interrupts);
        match result {
            Ok(mlua::Value::Boolean(unsaved)) => Ok(unsaved),
            Ok(_) => Err("저장 상태 조회는 불리언을 반환해야 합니다.".into()),
            Err(error) => Err(error.to_string()),
        }
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn frame_preview(&self) -> String {
        self.state.borrow().frame_stats.preview()
    }

    #[cfg(any(test, target_arch = "wasm32"))]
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

    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn effect_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "effect 활성 {} · 실행 {} · cleanup {}",
            state.component_effects, state.effect_runs, state.effect_cleanups
        )
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn spawn_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "on_spawn 활성 {} · 실행 {} · cleanup {}",
            state.component_spawns, state.spawn_runs, state.spawn_cleanups
        )
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn memo_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "memo 활성 {} · 계산 {} · 읽기 {}",
            state.component_memos, state.memo_runs, state.memo_reads
        )
    }

    #[cfg(target_arch = "wasm32")]
    pub fn list_preview(&self) -> String {
        let state = self.state.borrow();
        format!(
            "목록 {} · 항목 {} · 키 {}",
            state.component_lists, state.list_entries, state.list_keys
        )
    }
}
