use super::*;

#[test]
fn the_preview_reports_the_module_callback_and_mounted_world_at_the_interrupt() {
    let mut script = GameScript::with_modules(
        r#"local on_action = require("./world/input")
return function()
    engine.on_action(on_action)
    return engine.mount(engine.ChunkGrid({
        cell = {x = 8, y = 0, z = 8}, margin = 1,
        build = function(chunk)
            return engine.Block({
                cell = {x = chunk.x, y = 0, z = chunk.z}, occupied_size = {x = 1, y = 1, z = 1},
            })
        end,
    }))
end"#
            .into(),
        "world.luau",
        vec![(
            "world/input.luau".into(),
            "local function spin() while true do end end\nreturn function() spin() end".into(),
        )],
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Interact);
    let error = script.dispatch_next_action().unwrap_err();
    for expected in [
        "스크립트 실행 예산을 초과했습니다.",
        "콜백 on_action · assets/world/input.luau:2",
        "중단 위치 assets/world/input.luau:1",
        "VM 검사 10001 / 10000회",
        "배치 블록 1개 · 마운트 청크 1개",
    ] {
        assert!(error.contains(expected), "missing {expected}: {error}");
    }
    assert_eq!(script.input_error(), error);
}

#[test]
fn the_preview_counts_committed_chunks_when_building_a_new_chunk_runs_out_of_budget() {
    let mut script = GameScript::with_modules(
        r#"local build = require("./world/terrain")
return function()
    local cell, set_cell = engine.create_signal({x = 8, y = 0, z = 8})
    engine.on_action(function() set_cell({x = cell().x + 32, y = 0, z = 8}) end)
    return engine.mount(engine.ChunkGrid({cell = cell, margin = 1, build = build}))
end"#
            .into(),
        "world.luau",
        vec![(
            "world/terrain.luau".into(),
            r#"return function(chunk)
    if chunk.x >= 64 then while true do end end
    return engine.Block({
        cell = {x = chunk.x, y = 0, z = chunk.z}, occupied_size = {x = 1, y = 1, z = 1},
    })
end"#
                .into(),
        )],
    )
    .unwrap();
    script.enable_frame_metrics();
    script.start_layout().unwrap();
    script.queue_action(Action::Interact);
    script.dispatch_next_action().unwrap();
    let changes = script.flush_frame().unwrap();
    assert_eq!(changes.spawns.len(), 1);
    assert_eq!(changes.despawns.len(), 1);

    script.queue_action(Action::Interact);
    script.dispatch_next_action().unwrap();
    let error = script.flush_frame().unwrap_err();
    for expected in [
        "콜백 ChunkGrid.build · assets/world/terrain.luau:1",
        "중단 위치 assets/world/terrain.luau:2",
        "배치 블록 1개 · 마운트 청크 1개",
    ] {
        assert!(error.contains(expected), "missing {expected}: {error}");
    }
}
