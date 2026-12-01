use super::Patch;

pub(super) const PATCHES: &[Patch] = &[
    Patch {
        id: "events.dispatch_start",
        anchor: "    let context = DispatchContext {",
        replacement: "    let dispatch_start = web_time::Instant::now(); let context = DispatchContext {",
    },
    Patch {
        id: "events.setup",
        anchor: "        let screen = lua.create_table_from([",
        replacement: "        let setup_start = web_time::Instant::now();\n        let screen = lua.create_table_from([",
    },
    Patch {
        id: "events.prelude",
        anchor: "        let result = runner.call::<()>",
        replacement: "        crate::record_phase(\"prelude\", setup_start.elapsed());\n        let result = runner.call::<()>",
    },
    Patch {
        id: "events.scope_start",
        anchor: "    lua.scope(|scope| {",
        replacement: "    let result = crate::measure_phase(\"scope\", || lua.scope(|scope| {",
    },
    Patch {
        id: "events.scope_end",
        anchor: "    })\n}\n\nimpl DispatchContext",
        replacement: "    })); crate::record_phase(\"dispatch\", dispatch_start.elapsed()); result\n}\n\nimpl DispatchContext",
    },
    Patch {
        id: "events.event",
        anchor: "let event = context.event(lua, scope, &current.id)?;",
        replacement: "let event = crate::measure_phase(\"event\", || context.event(lua, scope, &current.id))?;",
    },
    Patch {
        id: "events.callback_borrowed",
        anchor: "event.call(handler)?;",
        replacement: "crate::measure_phase(\"callback\", || event.call(handler))?;",
    },
    Patch {
        id: "events.callback_owned",
        anchor: "event.call(&handler)?;",
        replacement: "crate::measure_phase(\"callback\", || event.call(&handler))?;",
    },
    Patch {
        id: "events.lookup_state",
        anchor: "let handler = state",
        replacement: "let lookup_start = web_time::Instant::now(); let handler = state",
    },
    Patch {
        id: "events.lookup_slot",
        anchor: "let handler = subscription.handler.borrow().clone();",
        replacement: "let lookup_start = web_time::Instant::now(); let handler = subscription.handler.borrow().clone();",
    },
    Patch {
        id: "events.lookup_end",
        anchor: "if let Some(handler) = handler {",
        replacement: "crate::record_phase(\"handler_lookup\", lookup_start.elapsed()); if let Some(handler) = handler {",
    },
    Patch {
        id: "events.table_start",
        anchor: "let current_target = if",
        replacement: "let table_start = web_time::Instant::now(); let current_target = if",
    },
    Patch {
        id: "events.table_end",
        anchor: "        event.set_metatable",
        replacement: "        crate::record_phase(\"event_table\", table_start.elapsed()); let finish_start = web_time::Instant::now();\n        event.set_metatable",
    },
    Patch {
        id: "events.event_finish",
        anchor: "        Ok(CallbackEvent { table: event, view })",
        replacement: "        crate::record_phase(\"event_finish\", finish_start.elapsed()); Ok(CallbackEvent { table: event, view })",
    },
    Patch {
        id: "events.runner_start",
        anchor: "let result = runner.call::<()>((",
        replacement: "let result = crate::measure_phase(\"runner\", || runner.call::<()>((",
    },
    Patch {
        id: "events.runner_end",
        anchor: "        ));\n        let cleared",
        replacement: "        )));\n        let cleared",
    },
];
