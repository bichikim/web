use super::*;

fn project(entry: &str, modules: &[(&str, &str)]) -> Result<GameScript, String> {
    GameScript::with_modules(
        entry.into(),
        "main.luau",
        modules
            .iter()
            .map(|(path, source)| ((*path).into(), (*source).into()))
            .collect(),
    )
}

#[test]
fn require_resolves_from_each_file_and_caches_canonical_paths() {
    let padding = "-".repeat(40 * 1024);
    let shared = format!("--{padding}\nreturn {{false_value = require('./false')}}");
    let entry = format!(
        "--{padding}\nlocal a = require('./shared')\n\
         local b = require('./nested/feature')\n\
         return function()\n\
             if a ~= b or a.false_value ~= false then fail() end\n\
         end"
    );
    let mut script = project(
        &entry,
        &[
            ("shared.luau", &shared),
            ("nested/feature.luau", "return require('../shared.luau')"),
            ("false.luau", "return false"),
        ],
    )
    .unwrap();
    script.start_layout().unwrap();
}

#[test]
fn require_rejects_missing_or_external_modules_and_cycles() {
    for (entry, message) in [
        ("require('./missing')", "모듈을 찾을 수 없습니다"),
        ("require('../outside')", "상대 경로"),
        ("require('/absolute')", "상대 경로"),
        ("require('./a')", "순환 require"),
        ("require('./empty')", "값을 반환해야"),
    ] {
        let error = project(
            entry,
            &[
                ("a.luau", "return require('./b')"),
                ("b.luau", "return require('./a')"),
                ("empty.luau", "return nil"),
            ],
        )
        .err()
        .unwrap();
        assert!(error.contains(message), "{entry}: {error}");
    }
}

#[test]
fn the_size_limit_applies_to_every_file_before_evaluation() {
    let large = " ".repeat(MAX_SOURCE_BYTES + 1);
    let error = project("return function() end", &[("large.luau", &large)])
        .err()
        .unwrap();
    assert!(error.contains("large.luau") && error.contains("64 KiB"));
    assert!(project(&large, &[]).err().unwrap().contains("64 KiB"));
}

#[test]
fn modules_share_the_vm_instruction_budget_and_sandbox() {
    let runaway = project(
        "return function() require('./loop') end",
        &[("loop.luau", "while true do end")],
    )
    .unwrap()
    .start_layout()
    .unwrap_err();
    assert!(runaway.contains("실행 예산"));
    let mut script = project(
        "return function() require('./capabilities') end",
        &[(
            "capabilities.luau",
            "if io or os or package or loadstring or getfenv then fail() end; return math.clamp(2, 0, 1)",
        )],
    )
    .unwrap();
    script.start_layout().unwrap();
}
