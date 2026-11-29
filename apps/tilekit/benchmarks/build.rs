#[path = "build/instrumentation/mod.rs"]
mod instrumentation;

use std::{
    env, fs,
    path::{Path, PathBuf},
};

fn main() -> std::io::Result<()> {
    let package = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let engine = package.parent().unwrap();
    let output = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    println!("cargo:rerun-if-env-changed=TILEKIT_EVENT_CANDIDATE");
    let candidate = env::var("TILEKIT_EVENT_CANDIDATE").ok();
    if let Some(candidate) = &candidate {
        assert!(
            [
                "array",
                "snapshot",
                "linked",
                "flat",
                "routed",
                "indexed",
                "buffers",
                "publication",
                "lean",
                "capacity",
                "bound",
                "compact",
                "gc2",
                "gc4",
                "gc8",
                "probe",
                "granular",
                "ready",
                "settled",
                "prepared"
            ]
            .contains(&candidate.as_str())
        );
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
    let mut source = fs::read_to_string(script_path)?;
    println!("cargo:rustc-check-cfg=cfg(typed_blocks)");
    let typed_blocks = source.contains("mod blocks;");
    if typed_blocks {
        println!("cargo:rustc-cfg=typed_blocks");
        copy_tree(&engine.join("src/script"), &output.join("script"))?;
        let frames = output.join("script/components/tests/frames.rs");
        let source = fs::read_to_string(&frames)?.replace(
            "../../../../assets/frames.luau",
            "../../../assets/frames.luau",
        );
        fs::write(frames, source)?;
        let examples = output.join("script/tests/examples.rs");
        let source = fs::read_to_string(&examples)?.replace(
            "std::fs::read_to_string(\"assets/block.luau\")",
            &format!(
                "std::fs::read_to_string({:?})",
                engine.join("assets/block.luau")
            ),
        );
        fs::write(examples, source)?;
    }
    fs::create_dir_all(output.join("script"))?;
    fs::copy(factory_path, output.join("script/dispatch.luau"))?;
    fs::copy(compact_path, output.join("script/compact.luau"))?;

    let publication_contracts = package.join("publication-contracts.rs");
    println!("cargo:rerun-if-changed={}", publication_contracts.display());
    for test in fs::read_to_string(publication_contracts)?
        .split("    #[test]")
        .skip(1)
    {
        let function = test.split("fn ").nth(1).unwrap().split('(').next().unwrap();
        if !source.contains(&format!("fn {function}(")) {
            let marker =
                "    #[test]\n    fn repeated_rebinding_preserves_order_and_bounds_retired_slots()";
            source = source.replace(marker, &("    #[test]".to_owned() + test + "\n" + marker));
        }
    }
    let contracts_path = package.join("contracts.rs");
    println!("cargo:rerun-if-changed={}", contracts_path.display());
    if !source.contains("fn negative_ancestor_queries_refresh_after_cross_branch_changes") {
        let marker =
            "    #[test]\n    fn repeated_rebinding_preserves_order_and_bounds_retired_slots()";
        if source.contains(marker) {
            source = source.replace(
                marker,
                &(fs::read_to_string(contracts_path)? + "\n" + marker),
            );
        }
    }
    let example = if typed_blocks {
        engine.join("assets/block.luau")
    } else {
        package.join("fixtures/block.luau")
    };
    println!("cargo:rerun-if-changed={}", example.display());
    source = source.replace(
        "std::fs::read_to_string(\"assets/block.luau\")",
        &format!("std::fs::read_to_string({:?})", example),
    );
    source = instrumentation::prepare(&source, env::var_os("CARGO_FEATURE_STRESS").is_some())
        .map_err(std::io::Error::other)?;
    let mut events = fs::read_to_string(event_path)?;
    let version = candidate.as_deref().unwrap_or_else(|| {
        if env::var_os("CARGO_FEATURE_BASELINE").is_some() {
            "baseline"
        } else if env::var_os("CARGO_FEATURE_REFERENCE").is_some() {
            "reference"
        } else if env::var_os("CARGO_FEATURE_PREVIOUS").is_some() {
            "previous"
        } else {
            "current"
        }
    });
    if env::var_os("CARGO_FEATURE_DIAGNOSTIC").is_some() {
        (source, events) = instrumentation::instrument(version, &source, &events)
            .map_err(std::io::Error::other)?;
    }
    fs::create_dir_all(output.join("assets"))?;
    fs::copy(
        engine.join("assets/frames.luau"),
        output.join("assets/frames.luau"),
    )?;
    println!(
        "cargo:rerun-if-changed={}",
        engine.join("assets/frames.luau").display()
    );
    fs::write(output.join("script.rs"), source)?;
    fs::write(output.join("events.rs"), events)?;
    fs::write(
        output.join("module.rs"),
        format!(
            "#[allow(dead_code, unused_imports)]\n#[path = {:?}]\nmod script;\n",
            output.join("script.rs")
        ),
    )?;
    Ok(())
}

fn copy_tree(source: &Path, destination: &Path) -> std::io::Result<()> {
    println!("cargo:rerun-if-changed={}", source.display());
    fs::create_dir_all(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let path = entry.path();
        let target = destination.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&path, &target)?;
        } else {
            fs::copy(path, target)?;
        }
    }
    Ok(())
}
