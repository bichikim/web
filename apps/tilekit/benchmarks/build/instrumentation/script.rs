use super::Patch;

pub(super) const PATCHES: &[Patch] = &[
    Patch {
        id: "script.routes",
        anchor: "    fn refresh_routes(&mut self) {",
        replacement: "    fn refresh_routes(&mut self) {\n let _phase = crate::PhaseTimer::new(\"routes\");",
    },
    Patch {
        id: "script.publication",
        anchor: "    fn refresh_subscriptions(&mut self, lua: &Lua, compact: &Function) -> mlua::Result<()> {",
        replacement: "    fn refresh_subscriptions(&mut self, lua: &Lua, compact: &Function) -> mlua::Result<()> {\n let _phase = crate::PhaseTimer::new(\"publication\");",
    },
    Patch {
        id: "script.eligibility",
        anchor: "    pub fn has_click_handler(&self, target: &str) -> bool {",
        replacement: "    pub fn has_click_handler(&self, target: &str) -> bool {\n let _phase = crate::PhaseTimer::new(\"eligibility\");",
    },
    Patch {
        id: "script.subscribe_bind_method",
        anchor: "        fields.add_field_method_get(\"subscribe\", |lua, block| {",
        replacement: "        fields.add_field_method_get(\"subscribe\", |lua, block| {\n let _phase = crate::PhaseTimer::new(\"subscribe_bind\");",
    },
    Patch {
        id: "script.subscribe_bind_function",
        anchor: "        fields.add_field_function_get(\"subscribe\", |lua, userdata| {",
        replacement: "        fields.add_field_function_get(\"subscribe\", |lua, userdata| {\n let _phase = crate::PhaseTimer::new(\"subscribe_bind\");",
    },
    Patch {
        id: "script.subscribe",
        anchor: "|lua, (event, handler): (String, Function)| {",
        replacement: "|lua, (event, handler): (String, Function)| {\n let _phase = crate::PhaseTimer::new(\"subscribe\");",
    },
    Patch {
        id: "script.dispose",
        anchor: "                let dispose = lua.create_function(move |_, ()| {",
        replacement: "                let dispose = lua.create_function(move |_, ()| {\n let _phase = crate::PhaseTimer::new(\"dispose\");",
    },
    Patch {
        id: "script.plan_ids",
        anchor: "        let ids: Vec<_> =",
        replacement: "        let _plan_phase = crate::PhaseTimer::new(\"plan_miss\");\n        let ids: Vec<_> =",
    },
    Patch {
        id: "script.plan_entries",
        anchor: "        let entries: Vec<_> =",
        replacement: "        let _plan_phase = crate::PhaseTimer::new(\"plan_miss\");\n        let entries: Vec<_> =",
    },
    Patch {
        id: "script.create_userdata",
        anchor: "            let block = userdata.borrow::<BlockHandle>()?.clone();",
        replacement: "            let _create_phase = crate::PhaseTimer::new(\"subscribe_create\");\n            let block = userdata.borrow::<BlockHandle>()?.clone();",
    },
    Patch {
        id: "script.create_receiver",
        anchor: "            let receiver = block.clone();",
        replacement: "            let _create_phase = crate::PhaseTimer::new(\"subscribe_create\");\n            let receiver = block.clone();",
    },
    Patch {
        id: "script.path_start",
        anchor: "let path = {",
        replacement: "let phase_start = web_time::Instant::now(); let path = {",
    },
    Patch {
        id: "script.path_interrupts",
        anchor: "            };\n            self.interrupts.set(0);",
        replacement: "            }; crate::record_phase(\"path\", phase_start.elapsed());\n            self.interrupts.set(0);",
    },
    Patch {
        id: "script.path_dispatch",
        anchor: "            };\n            events::dispatch(",
        replacement: "            }; crate::record_phase(\"path\", phase_start.elapsed());\n            events::dispatch(",
    },
    Patch {
        id: "script.path_label",
        anchor: "            };\n            let label = input.screen_position.x;",
        replacement: "            }; crate::record_phase(\"path\", phase_start.elapsed());\n            let label = input.screen_position.x;",
    },
    Patch {
        id: "script.event_seal",
        anchor: "            event.set_metatable(Some(metatable))?;",
        replacement: "            let seal_start = web_time::Instant::now(); event.set_metatable(Some(metatable))?;",
    },
    Patch {
        id: "script.event_sealed",
        anchor: "            Ok(event)",
        replacement: "            crate::record_phase(\"event_seal\", seal_start.elapsed()); Ok(event)",
    },
];
