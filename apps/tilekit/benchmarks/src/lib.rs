use std::{
    cell::{Cell, RefCell},
    hint::black_box,
    rc::Rc,
};

use bevy::{
    picking::pointer::PointerButton,
    prelude::{Vec2, Vec3},
};
use futures_util::FutureExt;
use web_time::Instant;

include!(concat!(env!("OUT_DIR"), "/module.rs"));

#[cfg(test)]
#[allow(dead_code)]
mod lifecycle {
    use crate::script::ScriptHandle;
    use bevy::{app::AppExit, prelude::*, tasks::IoTaskPool, window::WindowCloseRequested};
    include!(concat!(env!("OUT_DIR"), "/lifecycle.rs"));
}

#[cfg(test)]
use lifecycle::{advance_script_frame, shutdown_script};

#[cfg(target_arch = "wasm32")]
#[path = "../../src/allocator.rs"]
mod allocator;

use script::{ClickInput, ClickQueries, GameScript, ScriptHandle, SurfaceHit};

#[derive(Clone, Copy)]
enum Mode {
    Full,
    StopLeaf,
    StopRoot,
}

impl Mode {
    fn name(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::StopLeaf => "stop_leaf",
            Self::StopRoot => "stop_root",
        }
    }
    fn callbacks(self, depth: usize, per_node: usize) -> usize {
        match self {
            Self::StopLeaf => per_node,
            _ => depth * per_node,
        }
    }
    fn stop_level(self, depth: usize) -> usize {
        match self {
            Self::Full => 0,
            Self::StopLeaf => depth,
            Self::StopRoot => 1,
        }
    }
}

struct Fixture {
    script: ScriptHandle,
    targets: Vec<String>,
    cursor: Cell<usize>,
    callbacks: usize,
}

impl Fixture {
    fn new(depth: usize, per_node: usize, mode: Mode, clicks: usize) -> Result<Self, String> {
        let expected = clicks * mode.callbacks(depth, per_node);
        let stop_level = mode.stop_level(depth);
        let source = format!(
            r#"return function()
            local calls = 0
            local function record(event) calls += 1 end
            local function stopped(event) calls += 1; event.stop_propagation() end
            local parent = nil
            for level = 1, {depth} do
                local block = engine.spawn_block({{parent = parent, position = {{0, 0, 0}}, color = {{0, 0, 1}}}})
                for subscription = 1, {per_node} do
                    local callback = record
                    if level == {stop_level} and subscription == 1 then callback = stopped end
                    block.subscribe("click", callback)
                end
                parent = block
            end
            return function()
                if calls ~= {expected} then benchmark_callback_count_mismatch() end
            end
        end"#
        );
        Self::load(source, depth, mode.callbacks(depth, per_node))
    }

    fn rebinding(depth: usize, per_node: usize, mode: Mode, clicks: usize) -> Result<Self, String> {
        let expected = clicks * mode.callbacks(depth, per_node);
        let stop_level = mode.stop_level(depth);
        let source = format!(
            r#"return function()
            local calls = 0
            local function record(event) calls += 1 end
            local function stopped(event) calls += 1; event.stop_propagation() end
            local parent = nil
            for level = 1, {depth} do
                local block = engine.spawn_block({{parent = parent, position = {{0, 0, 0}}, color = {{0, 0, 1}}}})
                for subscription = 1, {per_node} do
                    if level == {depth} and subscription == 1 then
                        local stop_here = level == {stop_level}
                        local dispose
                        local function changing(event)
                            calls += 1
                            if stop_here then event.stop_propagation() end
                            dispose()
                            dispose = block.subscribe("click", changing)
                        end
                        dispose = block.subscribe("click", changing)
                    else
                        local callback = record
                        if level == {stop_level} and subscription == 1 then callback = stopped end
                        block.subscribe("click", callback)
                    end
                end
                parent = block
            end
            return function() if calls ~= {expected} then benchmark_callback_count_mismatch() end end
        end"#
        );
        Self::load(source, depth, mode.callbacks(depth, per_node))
    }

    fn sparse(depth: usize, ends: usize, mode: Mode, clicks: usize) -> Result<Self, String> {
        Self::sparse_case(depth, ends == 2, false, mode, clicks)
    }

    fn sparse_rebinding(depth: usize, _: usize, mode: Mode, clicks: usize) -> Result<Self, String> {
        Self::sparse_case(depth, false, true, mode, clicks)
    }

    fn sparse_case(
        depth: usize,
        ends: bool,
        rebind: bool,
        mode: Mode,
        clicks: usize,
    ) -> Result<Self, String> {
        let callbacks = if ends && !matches!(mode, Mode::StopLeaf) {
            2
        } else {
            1
        };
        let expected = clicks * callbacks;
        let stop_level = if ends {
            mode.stop_level(depth)
        } else if matches!(mode, Mode::Full) {
            0
        } else {
            1
        };
        let selected = if ends {
            format!("level == 1 or level == {depth}")
        } else {
            "level == 1".into()
        };
        let change = if rebind {
            "dispose(); dispose = block.subscribe(\"click\", callback)"
        } else {
            ""
        };
        let source = format!(
            r#"return function()
            local calls = 0
            local parent
            for level = 1, {depth} do
                local block = engine.spawn_block({{parent = parent, position = {{0,0,0}}, color = {{0,0,1}}}})
                if {selected} then
                    local dispose
                    local function callback(event)
                        calls += 1
                        if level == {stop_level} then event.stop_propagation() end
                        {change}
                    end
                    dispose = block.subscribe("click", callback)
                end
                parent = block
            end
            return function() if calls ~= {expected} then benchmark_callback_count_mismatch() end end
        end"#
        );
        Self::load(source, depth, callbacks)
    }

    fn alternating(depth: usize, _: usize, mode: Mode, clicks: usize) -> Result<Self, String> {
        let callbacks = mode.callbacks(depth, 1);
        let expected = callbacks * clicks;
        let stop_level = mode.stop_level(depth);
        let source = format!(
            r#"return function()
            local calls = 0
            local parent
            for level = 1, {depth} do
                local block = engine.spawn_block({{parent = parent, position = {{0,0,0}}, color = {{0,0,1}}}})
                local function record(event)
                    calls += 1
                    if level == {stop_level} then event.stop_propagation() end
                end
                block.subscribe("click", record)
                if level == {depth} then
                    local sibling = engine.spawn_block({{parent = parent, position = {{1,0,0}}, color = {{0,0,1}}}})
                    sibling.subscribe("click", record)
                end
                parent = block
            end
            return function() if calls ~= {expected} then benchmark_callback_count_mismatch() end end
        end"#
        );
        let mut fixture = Self::load(source, depth, callbacks)?;
        fixture.targets.push(format!("block-{}", depth + 1));
        Ok(fixture)
    }

    fn negative(depth: usize, _: usize, _mode: Mode, _clicks: usize) -> Result<Self, String> {
        Self::load(
            format!(
                r#"return function()
            local parent
            for level=1,{depth} do
                parent=engine.spawn_block({{parent=parent,position={{0,0,0}},color={{0,0,1}}}})
            end
            local other=engine.spawn_block({{position={{0,0,0}},color={{0,0,1}}}})
            other.subscribe("click",function() benchmark_wrong_target() end)
        end"#
            ),
            depth,
            0,
        )
    }

    fn load(source: String, depth: usize, callbacks: usize) -> Result<Self, String> {
        #[cfg(typed_blocks)]
        let source = format!(
            "{}\n{}",
            include_str!(concat!(env!("OUT_DIR"), "/script/tests/fixture.luau")),
            source.replace("engine.spawn_block(", "fixture_block(")
        );
        let mut script = GameScript::new(source)?;
        #[cfg(typed_blocks)]
        script.start_layout()?;
        #[cfg(not(typed_blocks))]
        script.spawn()?;
        Ok(Self {
            script: Rc::new(RefCell::new(script)),
            targets: vec![format!("block-{depth}")],
            cursor: Cell::new(0),
            callbacks,
        })
    }

    fn batch(&self, iterations: usize) -> Result<f64, String> {
        let started = Instant::now();
        for _ in 0..iterations {
            self.dispatch_once()?;
        }
        Ok(started.elapsed().as_secs_f64() * 1_000_000.0 / iterations as f64)
    }

    fn dispatch_once(&self) -> Result<(), String> {
        let mut local =
            |_: &str, _: Vec3| -> Result<Vec3, String> { panic!("unexpected geometry query") };
        let mut raycast =
            || -> Result<Vec<script::RayHit>, String> { panic!("unexpected raycast") };
        let cursor = self.cursor.get();
        let target = &self.targets[cursor % self.targets.len()];
        self.cursor.set(cursor.wrapping_add(1));
        let mut script = self.script.borrow_mut();
        if script.has_click_handler(target) {
            let changes = script.click(
                ClickInput {
                    target: target.clone(),
                    button: PointerButton::Primary,
                    screen_position: Vec2::new(480.0, 300.0),
                    hit: Some(SurfaceHit {
                        position: Some(Vec3::ZERO),
                        normal: Some(Vec3::Z),
                        distance: 5.0,
                    }),
                },
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )?;
            black_box(changes);
        }
        Ok(())
    }

    fn verify(self) -> Result<(), String> {
        self.script
            .borrow_mut()
            .shutdown()
            .now_or_never()
            .ok_or("benchmark cleanup unexpectedly yielded")?
    }
}

struct Measurement {
    mode: Mode,
    iterations: usize,
    warmup: usize,
    fixture: Fixture,
    samples: Vec<f64>,
}

pub fn scenarios() -> Vec<(usize, usize)> {
    if cfg!(feature = "stress") {
        vec![
            (16, 1),
            (16, 16),
            (32, 1),
            (32, 4),
            (32, 16),
            (64, 1),
            (64, 4),
            (64, 16),
            (128, 1),
            (128, 4),
            (128, 8),
            (256, 1),
            (256, 4),
        ]
    } else {
        vec![
            (1, 1),
            (1, 4),
            (1, 16),
            (2, 1),
            (2, 4),
            (2, 8),
            (4, 1),
            (4, 2),
            (4, 4),
            (8, 1),
            (8, 2),
            (16, 1),
        ]
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_triplet(
    depth: usize,
    per_node: usize,
    rounds: usize,
    seed: u32,
) -> Result<String, String> {
    measure_triplet(depth, per_node, rounds, seed, Fixture::new)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_rebinding(
    depth: usize,
    per_node: usize,
    rounds: usize,
    seed: u32,
) -> Result<String, String> {
    measure_triplet(depth, per_node, rounds, seed, Fixture::rebinding)
}

fn measure_triplet(
    depth: usize,
    per_node: usize,
    rounds: usize,
    seed: u32,
    create: fn(usize, usize, Mode, usize) -> Result<Fixture, String>,
) -> Result<String, String> {
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();
    let capacity = if cfg!(feature = "stress") { 1024 } else { 16 };
    if depth == 0
        || per_node == 0
        || depth > capacity
        || per_node > capacity
        || !(5..=101).contains(&rounds)
    {
        return Err("invalid benchmark dimensions".into());
    }
    let mut measurements = Vec::new();
    for mode in [Mode::Full, Mode::StopLeaf, Mode::StopRoot] {
        let pilot = create(depth, per_node, mode, 64)?;
        let estimate = pilot.batch(64)?;
        pilot.verify()?;
        let iterations = (15_000.0 / estimate).round().clamp(8.0, 100_000.0) as usize;
        let warmup = iterations * 6;
        let fixture = create(depth, per_node, mode, warmup + iterations * rounds)?;
        fixture.batch(warmup)?;
        measurements.push(Measurement {
            mode,
            iterations,
            warmup,
            fixture,
            samples: Vec::new(),
        });
    }
    let mut random = seed.max(1);
    for _ in 0..rounds {
        let mut order = [0, 1, 2];
        for index in (1..3).rev() {
            random ^= random << 13;
            random ^= random >> 17;
            random ^= random << 5;
            order.swap(index, random as usize % (index + 1));
        }
        for index in order {
            let measurement = &mut measurements[index];
            measurement
                .samples
                .push(measurement.fixture.batch(measurement.iterations)?);
        }
    }
    let mut rows = Vec::new();
    for measurement in measurements {
        let callbacks = measurement.fixture.callbacks;
        measurement.fixture.verify()?;
        rows.push(format!(r#"{{"mode":"{}","callbacks_per_click":{},"iterations":{},"warmup":{},"samples_us":{:?},"callback_count_verified":true}}"#,
            measurement.mode.name(), callbacks, measurement.iterations, measurement.warmup, measurement.samples));
    }
    Ok(format!(
        r#"{{"variant":"{}","capacity":{capacity},"depth":{depth},"per_node":{per_node},"rounds":{rounds},"seed":{seed},"modes":[{}]}}"#,
        if cfg!(feature = "stress") {
            "stress"
        } else {
            "supported"
        },
        rows.join(",")
    ))
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    fn console_error(message: &str);
}

fn report_error(message: &str) {
    #[cfg(target_arch = "wasm32")]
    console_error(message);
    #[cfg(not(target_arch = "wasm32"))]
    eprintln!("{message}");
}

#[cfg(feature = "diagnostic")]
thread_local! {
    static PHASES: RefCell<std::collections::BTreeMap<&'static str, (std::time::Duration, usize)>> = const { RefCell::new(std::collections::BTreeMap::new()) };
}

#[cfg(feature = "diagnostic")]
fn measure_phase<T>(name: &'static str, operation: impl FnOnce() -> T) -> T {
    let start = Instant::now();
    let result = operation();
    let elapsed = start.elapsed();
    record_phase(name, elapsed);
    result
}

#[cfg(feature = "diagnostic")]
struct PhaseTimer(&'static str, Instant);

#[cfg(feature = "diagnostic")]
impl PhaseTimer {
    fn new(name: &'static str) -> Self {
        Self(name, Instant::now())
    }
}

#[cfg(feature = "diagnostic")]
impl Drop for PhaseTimer {
    fn drop(&mut self) {
        record_phase(self.0, self.1.elapsed());
    }
}

#[cfg(feature = "diagnostic")]
pub fn profile_changes(depth: usize, per_node: usize, cold: bool) -> Result<String, String> {
    let mut totals = std::collections::BTreeMap::<String, (f64, usize)>::new();
    let rounds = if cold { 63 } else { 1 };
    let clicks = if cold { 1 } else { 2000 };
    let mut elapsed = 0.0;
    for _ in 0..rounds {
        let fixture = if cold {
            Fixture::new(depth, per_node, Mode::Full, 2)?
        } else {
            let fixture = Fixture::rebinding(depth, per_node, Mode::Full, clicks + 200)?;
            fixture.batch(200)?;
            fixture
        };
        PHASES.with(|phases| phases.borrow_mut().clear());
        elapsed += fixture.batch(clicks)?;
        PHASES.with(|phases| {
            for (name, (time, count)) in phases.borrow().iter() {
                let total = totals.entry(name.to_string()).or_default();
                total.0 += time.as_secs_f64() * 1_000_000.0;
                total.1 += count;
            }
        });
        if cold {
            fixture.batch(1)?;
        }
        fixture.verify()?;
    }
    let count = (rounds * clicks) as f64;
    let phases: Vec<_> = totals
        .iter()
        .map(|(name, (time, calls))| {
            format!(
                r#"{{"phase":"{name}","us_per_click":{},"calls_per_click":{}}}"#,
                time / count,
                *calls as f64 / count
            )
        })
        .collect();
    Ok(format!(
        r#"{{"depth":{depth},"per_node":{per_node},"cold":{cold},"total_us":{},"phases":[{}]}}"#,
        elapsed / rounds as f64,
        phases.join(",")
    ))
}

#[cfg(feature = "diagnostic")]
fn record_phase(name: &'static str, elapsed: std::time::Duration) {
    PHASES.with(|phases| {
        let mut phases = phases.borrow_mut();
        let (total, count) = phases.entry(name).or_default();
        *total += elapsed;
        *count += 1;
    });
}

#[cfg(feature = "diagnostic")]
pub fn profile_case(depth: usize, per_node: usize) -> Result<String, String> {
    let warmup = 200;
    let clicks = 1000;
    let fixture = Fixture::new(depth, per_node, Mode::Full, warmup + clicks)?;
    fixture.batch(warmup)?;
    PHASES.with(|phases| phases.borrow_mut().clear());
    let total = fixture.batch(clicks)?;
    fixture.verify()?;
    let phases = PHASES.with(|phases| {
        phases
            .borrow()
            .iter()
            .map(|(name, (time, count))| {
                format!(
                    r#"{{"phase":"{name}","us_per_click":{},"calls_per_click":{}}}"#,
                    time.as_secs_f64() * 1_000_000.0 / clicks as f64,
                    *count as f64 / clicks as f64
                )
            })
            .collect::<Vec<_>>()
            .join(",")
    });
    Ok(format!(
        r#"{{"depth":{depth},"per_node":{per_node},"total_us":{total},"phases":[{phases}]}}"#
    ))
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn benchmark_scenarios() -> String {
    let entries = scenarios()
        .into_iter()
        .map(|(depth, per_node)| format!("[{depth},{per_node}]"))
        .collect::<Vec<_>>();
    format!("[{}]", entries.join(","))
}

fn event_cases() -> Vec<(&'static str, usize, usize)> {
    if cfg!(feature = "stress") {
        vec![
            ("stable", 256, 4),
            ("stable", 256, 1),
            ("stable", 64, 16),
            ("rebind", 256, 4),
            ("sparse", 256, 1),
            ("sparse", 256, 2),
            ("alternating", 255, 1),
            ("sparse_rebind", 256, 1),
        ]
    } else {
        vec![
            ("stable", 1, 16),
            ("stable", 16, 1),
            ("stable", 4, 4),
            ("rebind", 1, 16),
            ("rebind", 16, 1),
            ("sparse", 16, 1),
            ("sparse", 16, 2),
            ("alternating", 15, 1),
            ("sparse_rebind", 16, 1),
        ]
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn event_scenarios() -> String {
    format_cases(event_cases())
}

fn event_focus_cases() -> Vec<(&'static str, usize, usize)> {
    let mut cases = event_cases();
    cases.push((
        "negative",
        if cfg!(feature = "stress") { 255 } else { 15 },
        1,
    ));
    cases
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn event_focus_scenarios() -> String {
    format_cases(event_focus_cases())
}

fn format_cases(cases: Vec<(&'static str, usize, usize)>) -> String {
    let rows: Vec<_> = cases
        .iter()
        .map(|(workload, depth, count)| format!(r#"["{workload}",{depth},{count}]"#))
        .collect();
    format!("[{}]", rows.join(","))
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_event_case(index: usize, rounds: usize, seed: u32) -> Result<String, String> {
    let (workload, depth, count) = event_focus_cases()
        .get(index)
        .copied()
        .ok_or("invalid event case")?;
    let create = match workload {
        "stable" => Fixture::new,
        "rebind" => Fixture::rebinding,
        "sparse" => Fixture::sparse,
        "alternating" => Fixture::alternating,
        "sparse_rebind" => Fixture::sparse_rebinding,
        "negative" => Fixture::negative,
        _ => return Err("invalid event workload".into()),
    };
    measure_triplet(depth, count, rounds, seed, create)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn clock_quantum_us() -> f64 {
    let mut previous = Instant::now();
    let mut minimum = f64::INFINITY;
    for _ in 0..4096 {
        let now = Instant::now();
        let elapsed = now.duration_since(previous).as_secs_f64() * 1_000_000.0;
        if elapsed > 0.0 {
            minimum = minimum.min(elapsed);
        }
        previous = now;
    }
    if minimum.is_finite() { minimum } else { 0.0 }
}

/// Measures the first and second click after registration, excluding VM setup.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_cold(depth: usize, per_node: usize, rounds: usize) -> Result<String, String> {
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();
    let mut setup = Vec::new();
    let mut memory = Vec::new();
    let mut cold = Vec::new();
    let mut second = Vec::new();
    for _ in 0..rounds {
        let start = Instant::now();
        let fixture = Fixture::new(depth, per_node, Mode::Full, 2)?;
        setup.push(start.elapsed().as_secs_f64() * 1_000_000.0);
        memory.push(fixture.script.borrow().benchmark_memory());
        cold.push(fixture.batch(1)?);
        second.push(fixture.batch(1)?);
        fixture.verify()?;
    }
    Ok(format!(
        r#"{{"depth":{depth},"per_node":{per_node},"setup_us":{setup:?},"vm_bytes_after_setup":{memory:?},"cold_us":{cold:?},"second_us":{second:?},"callback_count_verified":true}}"#
    ))
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_cold_batches(
    depth: usize,
    per_node: usize,
    rounds: usize,
    width: usize,
) -> Result<String, String> {
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();
    if !(5..=31).contains(&rounds) || !(8..=64).contains(&width) {
        return Err("invalid cold batch dimensions".into());
    }
    let mut setup = Vec::new();
    let mut cold = Vec::new();
    let mut second = Vec::new();
    let mut memory = Vec::new();
    for _ in 0..rounds {
        let start = Instant::now();
        let fixtures: Vec<_> = (0..width)
            .map(|_| Fixture::new(depth, per_node, Mode::Full, 2))
            .collect::<Result<_, _>>()?;
        setup.push(start.elapsed().as_secs_f64() * 1_000_000.0 / width as f64);
        memory.push(
            fixtures
                .iter()
                .map(|fixture| fixture.script.borrow().benchmark_memory())
                .sum::<usize>()
                / width,
        );
        let start = Instant::now();
        for fixture in &fixtures {
            fixture.dispatch_once()?;
        }
        cold.push(start.elapsed().as_secs_f64() * 1_000_000.0 / width as f64);
        let start = Instant::now();
        for fixture in &fixtures {
            fixture.dispatch_once()?;
        }
        second.push(start.elapsed().as_secs_f64() * 1_000_000.0 / width as f64);
        for fixture in fixtures {
            fixture.verify()?;
        }
    }
    Ok(format!(
        r#"{{"depth":{depth},"per_node":{per_node},"width":{width},"rounds":{rounds},"setup_us":{setup:?},"cold_us":{cold:?},"second_us":{second:?},"vm_bytes_after_setup":{memory:?},"callback_count_verified":true}}"#
    ))
}

#[cfg(feature = "diagnostic")]
type Interrupt = unsafe extern "C-unwind" fn(*mut mlua::ffi::lua_State, std::os::raw::c_int);
#[cfg(feature = "diagnostic")]
thread_local! {
    static ORIGINAL_INTERRUPT: Cell<Option<Interrupt>> = const { Cell::new(None) };
    static GC_START: RefCell<Option<Instant>> = const { RefCell::new(None) };
    static GC_MAX_US: Cell<f64> = const { Cell::new(0.0) };
}

#[cfg(feature = "diagnostic")]
unsafe extern "C-unwind" fn trace_interrupt(
    state: *mut mlua::ffi::lua_State,
    gc: std::os::raw::c_int,
) {
    if gc >= 0 {
        GC_START.with(|start| {
            let mut start = start.borrow_mut();
            if let Some(started) = start.take() {
                let phase = match gc {
                    0 => "gc_pause",
                    1 => "gc_propagate",
                    2 => "gc_propagate_again",
                    3 => "gc_atomic",
                    4 => "gc_sweep",
                    _ => "gc_unknown",
                };
                let elapsed = started.elapsed();
                GC_MAX_US.set(GC_MAX_US.get().max(elapsed.as_secs_f64() * 1_000_000.0));
                record_phase(phase, elapsed);
            } else {
                *start = Some(Instant::now());
            }
        });
    }
    if let Some(original) = ORIGINAL_INTERRUPT.get() {
        unsafe {
            original(state, gc);
        }
    }
}

#[cfg(feature = "diagnostic")]
unsafe fn trace_gc(state: *mut mlua::ffi::lua_State) {
    let callbacks = unsafe { &mut *mlua::ffi::lua_callbacks(state) };
    ORIGINAL_INTERRUPT.set(callbacks.interrupt);
    callbacks.interrupt = Some(trace_interrupt);
}

/// Isolates initial dispatches; GC changes are diagnostic controls, never engine policy.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_sequence(depth: usize, per_node: usize, gc: &str) -> Result<String, String> {
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();
    if !["normal", "stopped", "collected"].contains(&gc) {
        return Err("invalid GC control".into());
    }
    const ROUNDS: usize = 11;
    const WIDTH: usize = 32;
    const CLICKS: usize = 5;
    let mut setup = Vec::new();
    let mut times = vec![Vec::new(); CLICKS];
    let mut memory = vec![Vec::new(); CLICKS + 1];
    #[cfg(feature = "diagnostic")]
    let mut phases = vec![std::collections::BTreeMap::<String, (f64, usize)>::new(); CLICKS];
    #[cfg(feature = "diagnostic")]
    let mut gc_max = vec![Vec::new(); CLICKS];
    for _ in 0..ROUNDS {
        let setup_start = Instant::now();
        let fixtures = (0..WIDTH)
            .map(|_| Fixture::new(depth, per_node, Mode::Full, CLICKS))
            .collect::<Result<Vec<_>, _>>()?;
        setup.push(setup_start.elapsed().as_secs_f64() * 1_000_000.0 / WIDTH as f64);
        for fixture in &fixtures {
            #[cfg(feature = "diagnostic")]
            fixture
                .script
                .borrow()
                .benchmark_trace_gc()
                .map_err(|e| e.to_string())?;
            if gc == "stopped" {
                fixture.script.borrow().benchmark_stop_gc();
            }
        }
        memory[0].push(
            fixtures
                .iter()
                .map(|f| f.script.borrow().benchmark_memory())
                .sum::<usize>()
                / WIDTH,
        );
        for click in 0..CLICKS {
            if gc == "collected" && click == 1 {
                for fixture in &fixtures {
                    fixture
                        .script
                        .borrow()
                        .benchmark_collect_gc()
                        .map_err(|e| e.to_string())?;
                }
            }
            #[cfg(feature = "diagnostic")]
            {
                PHASES.with(|p| p.borrow_mut().clear());
                GC_MAX_US.set(0.0);
            }
            let start = Instant::now();
            for fixture in &fixtures {
                fixture.dispatch_once()?;
            }
            times[click].push(start.elapsed().as_secs_f64() * 1_000_000.0 / WIDTH as f64);
            #[cfg(feature = "diagnostic")]
            PHASES.with(|p| {
                for (name, (time, count)) in p.borrow().iter() {
                    let total = phases[click].entry(name.to_string()).or_default();
                    total.0 += time.as_secs_f64() * 1_000_000.0;
                    total.1 += count;
                }
            });
            #[cfg(feature = "diagnostic")]
            gc_max[click].push(GC_MAX_US.get());
            memory[click + 1].push(
                fixtures
                    .iter()
                    .map(|f| f.script.borrow().benchmark_memory())
                    .sum::<usize>()
                    / WIDTH,
            );
        }
        for fixture in fixtures {
            fixture.verify()?;
        }
    }
    #[cfg(feature = "diagnostic")]
    let diagnostic = format!(
        ",\"gc_step_max_us\":{gc_max:?},\"phases\":[{}]",
        phases
            .iter()
            .map(|p| format!(
                "[{}]",
                p.iter()
                    .map(|(name, (time, calls))| format!(
                        r#"{{"phase":"{name}","us_per_click":{},"calls_per_click":{}}}"#,
                        time / (ROUNDS * WIDTH) as f64,
                        *calls as f64 / (ROUNDS * WIDTH) as f64
                    ))
                    .collect::<Vec<_>>()
                    .join(",")
            ))
            .collect::<Vec<_>>()
            .join(",")
    );
    #[cfg(not(feature = "diagnostic"))]
    let diagnostic = "";
    Ok(format!(
        r#"{{"depth":{depth},"per_node":{per_node},"gc":"{gc}","width":{WIDTH},"rounds":{ROUNDS},"setup_us":{setup:?},"times_us":{times:?},"memory":{memory:?},"callback_count_verified":true{diagnostic}}}"#
    ))
}

/// Samples VM allocation during a sustained workload; not a process RSS measurement.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn run_retention(rebind: bool) -> Result<String, String> {
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();
    const CLICKS: usize = 20_000;
    const BATCH: usize = 32;
    let create = if rebind {
        Fixture::rebinding
    } else {
        Fixture::new
    };
    let fixture = create(16, 1, Mode::Full, CLICKS)?;
    let mut memory = vec![fixture.script.borrow().benchmark_memory()];
    let start = Instant::now();
    for _ in 0..(CLICKS / BATCH) {
        for _ in 0..BATCH {
            fixture.dispatch_once()?;
        }
        memory.push(fixture.script.borrow().benchmark_memory());
    }
    let elapsed = start.elapsed().as_secs_f64() * 1_000_000.0;
    fixture.verify()?;
    Ok(format!(
        r#"{{"rebind":{rebind},"clicks":{CLICKS},"sample_interval":{BATCH},"memory":{memory:?},"total_us":{elapsed},"callback_count_verified":true}}"#
    ))
}
