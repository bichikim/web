use super::*;

impl GameScript {
    pub fn shutdown(&mut self) -> ShutdownFuture {
        if let Some(future) = &self.shutdown {
            return future.clone();
        }
        self.clear_input();
        self.screen = screen::Screen::default();
        {
            let mut state = self.state.borrow_mut();
            state.phase = Phase::Stopping;
            state.frame_pending = false;
            state.frame_stats.cancel();
            state.commands.clear();
        }
        self.interrupts.set(0);
        if let Some(preview) = &mut self.preview_status {
            preview.read = None;
            preview.minimap = minimap::PreviewMinimap::default();
            preview.unsaved = None;
        }
        let key = self.cleanup.take();
        let lua = self.lua.clone();
        let state = self.state.clone();
        let frames = self.frames.clone();
        let handles = self.handles.clone();
        let close_components = self.components.close.clone();
        let future = async move {
            let result = async {
                if let Some(key) = key {
                    let cleanup: Function = lua.registry_value(&key)?;
                    lua.remove_registry_value(key)?;
                    cleanup.call_async::<()>(()).await?;
                }
                Ok::<(), mlua::Error>(())
            }
            .await;
            let closed = close_components.call::<()>(());
            let cleared = handles.clear();
            let result = result.and(closed).and(cleared);
            let mut state = state.borrow_mut();
            state.frame_pending = false;
            state.frame_stats.cancel();
            state.commands.clear();
            state.dispatch_plan = None;
            state.handler_query = None;
            state.dirty_nodes.clear();
            state.event_nodes.clear();
            state.active_handlers = 0;
            state.blocks.clear();
            state.instances.clear();
            state.nodes = nodes::NodeState::default();
            state.managed.clear();
            state.managed_colors.clear();
            state.retiring.clear();
            state.managed_orders.clear();
            state.managed_layout.clear();
            state.placements.clear();
            state.occupied.clear();
            state.fractional.clear();
            state.pushes.clear();
            state.physics_pending = false;
            state.scenes.clear();
            state.parents.clear();
            state.local_cells.clear();
            state.phase = Phase::Stopped;
            frames.borrow_mut().clear();
            lua.expire_registry_values();
            result.map_err(|error| error.to_string())
        }
        .boxed_local()
        .shared();
        self.shutdown = Some(future.clone());
        future
    }

    pub fn shutdown_result(&self) -> Option<Result<(), String>> {
        self.shutdown
            .as_ref()
            .and_then(|future| future.peek().cloned())
    }

    pub fn advance_frame(&self) {
        for complete in self.frames.borrow_mut().drain(..) {
            let _ = complete.send(());
        }
    }
}

impl Drop for GameScript {
    fn drop(&mut self) {
        if self.shutdown_result().is_none()
            && let Some(Err(error)) = self.shutdown().now_or_never()
        {
            crate::report_error(&error);
        }
        self.frames.borrow_mut().clear();
        let mut state = self.state.borrow_mut();
        state.dispatch_plan = None;
        state.handler_query = None;
        state.dirty_nodes.clear();
        state.event_nodes.clear();
        state.active_handlers = 0;
    }
}
