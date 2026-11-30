use super::*;
use std::{fs, path::PathBuf};

fn package() -> PathBuf {
    PathBuf::from(file!())
        .canonicalize()
        .unwrap()
        .parent()
        .unwrap()
        .join("../..")
        .canonicalize()
        .unwrap()
}

fn sources(version: &str) -> (String, String) {
    let package = package();
    let directory = match version {
        "current" => package.join("../src"),
        "baseline" | "previous" | "reference" => package.join(version),
        candidate => package.join("candidates").join(candidate),
    };
    let events = if version == "current" {
        "script/events.rs"
    } else {
        "events.rs"
    };
    (
        fs::read_to_string(directory.join("script.rs")).unwrap(),
        fs::read_to_string(directory.join(events)).unwrap(),
    )
}

#[test]
fn every_supported_version_matches_its_explicit_contract() {
    for (version, _) in versions::VERSIONS {
        let (source, events) = sources(version);
        instrument(version, &source, &events).unwrap_or_else(|error| panic!("{error}"));
    }
}

#[test]
fn fixtures_preserve_exact_insertion_order_and_boundaries() {
    for version in [
        "current",
        "baseline",
        "previous",
        "reference",
        "array",
        "snapshot",
        "indexed",
        "buffers",
        "publication",
    ] {
        let name = match version {
            "baseline" => "scoped",
            "previous" => "scoped-lookup",
            "reference" => "runner",
            name => name,
        };
        let directory = package().join("fixtures/instrumentation").join(name);
        let read = |name| fs::read_to_string(directory.join(name)).unwrap();
        let result = instrument(version, &read("script.txt"), &read("events.txt")).unwrap();
        assert_eq!(result.0, read("script.expected.txt"), "{version} script");
        assert_eq!(result.1, read("events.expected.txt"), "{version} events");
    }
}

#[test]
fn missing_anchor_reports_the_version_and_hook() {
    let (source, events) = sources("current");
    let changed = source.replace("let label = input.screen_position.x;", "let label = 0.0;");
    assert_eq!(
        instrument("current", &changed, &events).unwrap_err(),
        "current: script.path_label expected 1 anchor(s), found 0"
    );
}

#[test]
fn duplicate_anchor_is_rejected_before_any_output_is_returned() {
    let (source, events) = sources("current");
    let changed = format!("{source}\n    fn refresh_routes(&mut self) {{");
    assert_eq!(
        instrument("current", &changed, &events).unwrap_err(),
        "current: script.routes expected 1 anchor(s), found 2"
    );
}

#[test]
fn absent_hooks_cannot_silently_become_active() {
    let (source, events) = sources("current");
    let changed = format!("{source}\n        let ids: Vec<_> =");
    assert_eq!(
        instrument("current", &changed, &events).unwrap_err(),
        "current: script.plan_ids expected 0 anchor(s), found 1"
    );
}

#[test]
fn unsupported_versions_are_rejected() {
    assert_eq!(
        instrument("eager", "", "").unwrap_err(),
        "unknown instrumentation version: eager"
    );
}

#[test]
fn malformed_contracts_are_rejected() {
    let mut entries = ["wrong=1"].into_iter();
    assert!(
        apply("fixture", "", script::PATCHES, &mut entries)
            .unwrap_err()
            .contains("invalid contract for script.routes")
    );
}

#[test]
fn instrumentation_cannot_be_applied_twice() {
    let (source, events) = sources("current");
    let (source, events) = instrument("current", &source, &events).unwrap();
    assert!(instrument("current", &source, &events).is_err());
}

#[test]
fn controls_preserve_limits_and_do_not_add_timers() {
    for (version, _) in versions::VERSIONS {
        let (source, _) = sources(version);
        let prepared = prepare(&source, false).unwrap();
        assert_eq!(prepared.matches("pub fn benchmark_memory").count(), 1);
        assert_eq!(prepared.matches("pub fn benchmark_trace_gc").count(), 1);
        assert!(
            prepared.contains("#[cfg(feature = \"diagnostic\")]\n    pub fn benchmark_trace_gc")
        );
        assert!(!prepared.contains("crate::PhaseTimer"));
        assert!(prepared.contains("const MAX_COMMANDS: usize = 16;"));
        assert!(prepared.contains("const MAX_HANDLERS: usize = 16;"));
        let stress = prepare(&source, true).unwrap();
        assert!(stress.contains("const MAX_COMMANDS: usize = 1024;"));
        assert!(stress.contains("const MAX_HANDLERS: usize = 1024;"));
    }
}

#[test]
fn controls_reject_missing_or_duplicate_insertion_sites() {
    assert!(prepare("", false).is_err());
    assert!(prepare("    pub fn spawn(    pub fn spawn(", false).is_err());
    assert!(prepare("    pub fn spawn(", true).is_err());
}
