use std::{env, fs, path::PathBuf};

fn main() -> std::io::Result<()> {
    let package = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let engine = package.parent().unwrap();
    let output = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    println!("cargo:rerun-if-env-changed=TILEKIT_EVENT_CANDIDATE");
    let candidate = env::var("TILEKIT_EVENT_CANDIDATE").ok();
    if let Some(candidate) = &candidate {
        assert!(["array", "snapshot", "linked", "flat", "routed"].contains(&candidate.as_str()));
    }
    let (script_path, event_path) = if let Some(candidate) = &candidate {
        let directory = package.join("candidates").join(candidate);
        (directory.join("script.rs"), directory.join("events.rs"))
    } else if env::var_os("CARGO_FEATURE_BASELINE").is_some() {
        (
            package.join("baseline/script.rs"),
            package.join("baseline/events.rs"),
        )
    } else if env::var_os("CARGO_FEATURE_REFERENCE").is_some() {
        (
            package.join("reference/script.rs"),
            package.join("reference/events.rs"),
        )
    } else if env::var_os("CARGO_FEATURE_PREVIOUS").is_some() {
        (
            package.join("previous/script.rs"),
            package.join("previous/events.rs"),
        )
    } else {
        (
            engine.join("src/script.rs"),
            engine.join("src/script/events.rs"),
        )
    };
    let factory_path = if let Some(candidate) = &candidate {
        package
            .join("candidates")
            .join(candidate)
            .join("dispatch.luau")
    } else if env::var_os("CARGO_FEATURE_REFERENCE").is_some() {
        package.join("reference/dispatch.luau")
    } else {
        engine.join("src/script/dispatch.luau")
    };
    let compact_path = if let Some(candidate) = &candidate {
        package
            .join("candidates")
            .join(candidate)
            .join("compact.luau")
    } else {
        engine.join("src/script/compact.luau")
    };
    let lifecycle_path = engine.join("src/lib.rs");
    println!("cargo:rerun-if-changed={}", lifecycle_path.display());
    let lifecycle = fs::read_to_string(lifecycle_path)?;
    let lifecycle = &lifecycle[lifecycle.find("fn advance_script_frame(").unwrap()..];
    let lifecycle = lifecycle
        .replace(
            "fn advance_script_frame(",
            "pub(crate) fn advance_script_frame(",
        )
        .replace("fn shutdown_script(", "pub(crate) fn shutdown_script(");
    fs::write(output.join("lifecycle.rs"), lifecycle)?;
    println!("cargo:rerun-if-changed={}", compact_path.display());
    for path in [&script_path, &event_path, &factory_path] {
        println!("cargo:rerun-if-changed={}", path.display());
    }
    fs::create_dir_all(output.join("script"))?;
    fs::copy(factory_path, output.join("script/dispatch.luau"))?;
    fs::copy(compact_path, output.join("script/compact.luau"))?;
    let mut source = fs::read_to_string(script_path)?;
    source = source.replace(
        "std::fs::read_to_string(\"assets/block.luau\")",
        &format!(
            "std::fs::read_to_string({:?})",
            engine.join("assets/block.luau")
        ),
    );
    if env::var_os("CARGO_FEATURE_STRESS").is_some() {
        for name in ["MAX_COMMANDS", "MAX_HANDLERS"] {
            let original = format!("const {name}: usize = 16;");
            assert_eq!(
                source.matches(&original).count(),
                1,
                "benchmark capacity patch no longer matches"
            );
            source = source.replace(&original, &format!("const {name}: usize = 1024;"));
        }
    }
    let mut events = fs::read_to_string(event_path)?;
    if env::var_os("CARGO_FEATURE_DIAGNOSTIC").is_some() {
        source = source.replace(
            "let path = {",
            "let phase_start = web_time::Instant::now(); let path = {",
        );
        source = source.replace("            };\n            self.interrupts.set(0);", "            }; crate::record_phase(\"path\", phase_start.elapsed());\n            self.interrupts.set(0);");
        source = source.replace("            };\n            events::dispatch(", "            }; crate::record_phase(\"path\", phase_start.elapsed());\n            events::dispatch(");
        events = events.replace(
            "    let context = DispatchContext {",
            "    let dispatch_start = web_time::Instant::now(); let context = DispatchContext {",
        );
        events = events.replace(
            "    lua.scope(|scope| {",
            "    let result = crate::measure_phase(\"scope\", || lua.scope(|scope| {",
        );
        events = events.replace("    })\n}\n\nimpl DispatchContext", "    })); crate::record_phase(\"dispatch\", dispatch_start.elapsed()); result\n}\n\nimpl DispatchContext");
        events = events.replace("let event = context.event(lua, scope, &current.id)?;", "let event = crate::measure_phase(\"event\", || context.event(lua, scope, &current.id))?;");
        for call in ["event.call(handler)?;", "event.call(&handler)?;"] {
            events = events.replace(
                call,
                &format!(
                    "crate::measure_phase(\"callback\", || {})?;",
                    call.trim_end_matches("?;")
                ),
            );
        }
        for lookup in [
            "let handler = state",
            "let handler = subscription.handler.borrow().clone();",
        ] {
            events = events.replace(
                lookup,
                &format!("let lookup_start = web_time::Instant::now(); {lookup}"),
            );
        }
        events = events.replace("if let Some(handler) = handler {", "crate::record_phase(\"handler_lookup\", lookup_start.elapsed()); if let Some(handler) = handler {");
        if events.contains("let current_target = if") {
            events = events.replace(
                "let current_target = if",
                "let table_start = web_time::Instant::now(); let current_target = if",
            );
            events = events.replace("        event.set_metatable", "        crate::record_phase(\"event_table\", table_start.elapsed()); let finish_start = web_time::Instant::now();\n        event.set_metatable");
            events = events.replace("        Ok(CallbackEvent { table: event, view })", "        crate::record_phase(\"event_finish\", finish_start.elapsed()); Ok(CallbackEvent { table: event, view })");
        }
        if events.contains("let result = runner.call::<()>") {
            events = events.replace(
                "let result = runner.call::<()>((",
                "let result = crate::measure_phase(\"runner\", || runner.call::<()>((",
            );
            events = events.replace(
                "        ));\n        let cleared",
                "        )));\n        let cleared",
            );
            source = source.replace("            event.set_metatable(Some(metatable))?;", "            let seal_start = web_time::Instant::now(); event.set_metatable(Some(metatable))?;");
            source = source.replace(
                "            Ok(event)",
                "            crate::record_phase(\"event_seal\", seal_start.elapsed()); Ok(event)",
            );
        }
        assert_eq!(source.matches("crate::record_phase(\"path\"").count(), 1);
        assert_eq!(
            events.matches("crate::record_phase(\"dispatch\"").count(),
            1
        );
        let measured_phases = if events.contains("runner.call::<()>") {
            vec!["runner", "scope"]
        } else {
            vec!["event", "callback", "scope"]
        };
        for phase in measured_phases {
            assert_eq!(
                events
                    .matches(&format!("crate::measure_phase(\"{phase}\""))
                    .count(),
                1
            );
        }
    }
    fs::write(output.join("script.rs"), source)?;
    fs::write(output.join("events.rs"), events)?;
    fs::write(
        output.join("module.rs"),
        format!(
            "#[allow(dead_code)]\n#[path = {:?}]\nmod script;\n",
            output.join("script.rs")
        ),
    )?;
    Ok(())
}
