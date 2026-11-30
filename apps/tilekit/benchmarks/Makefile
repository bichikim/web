SHELL := /bin/bash
.DEFAULT_GOAL := native
WASM_BINDGEN ?= wasm-bindgen
BASELINE_FEATURE ?= baseline
EVENT_CANDIDATES ?= array snapshot linked flat routed
WASI_LIB = $(WASI_SDK_PATH)/share/wasi-sysroot/lib/wasm32-wasip1
ENGINE_TARGET := $(abspath ../target)

.PHONY: native native-comparison web comparison-web web-supported web-stress web-before-supported web-before-stress

.PHONY: event-candidates
event-candidates:
	for candidate in $(EVENT_CANDIDATES); do \
	  TILEKIT_EVENT_CANDIDATE=$$candidate $(MAKE) native web || exit 1; \
	  cp dist/native-supported dist/events-$$candidate-supported; \
	  cp dist/native-stress dist/events-$$candidate-stress; \
	  mkdir -p dist/$$candidate-supported dist/$$candidate-stress; \
	  cp dist/supported/* dist/$$candidate-supported/; \
	  cp dist/stress/* dist/$$candidate-stress/; \
	done
	python3 prepare-candidates.py

native:
	cargo build --locked --offline --release --target-dir $(ENGINE_TARGET)
	mkdir -p dist
	cp $(ENGINE_TARGET)/release/dispatch-benchmark dist/native-supported
	cargo build --locked --offline --release --features stress --target-dir $(ENGINE_TARGET)
	cp $(ENGINE_TARGET)/release/dispatch-benchmark dist/native-stress

web: web-supported web-stress
	python3 prepare.py

comparison-web: web-supported web-stress web-before-supported web-before-stress
	BENCH_REFERENCE=$(BASELINE_FEATURE) python3 prepare.py

native-comparison: native
	cp dist/native-supported dist/native-after-supported
	cp dist/native-stress dist/native-after-stress
	cargo build --locked --offline --release --features $(BASELINE_FEATURE) --target-dir $(ENGINE_TARGET)
	cp $(ENGINE_TARGET)/release/dispatch-benchmark dist/native-before-supported
	cargo build --locked --offline --release --features $(BASELINE_FEATURE),stress --target-dir $(ENGINE_TARGET)
	cp $(ENGINE_TARGET)/release/dispatch-benchmark dist/native-before-stress

web-stress: BENCH_FEATURES := --features stress
web-before-supported: BENCH_FEATURES := --features $(BASELINE_FEATURE)
web-before-stress: BENCH_FEATURES := --features $(BASELINE_FEATURE),stress

web-supported web-stress web-before-supported web-before-stress:
	env CC_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/clang" \
	  CXX_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/clang++" \
	  AR_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/llvm-ar" \
	  CXXSTDLIB_wasm32_unknown_unknown=c++ \
	  CFLAGS_wasm32_unknown_unknown=--target=wasm32-wasip1 \
	  LUAU_CXXFLAGS='--target=wasm32-wasip1 -fexceptions -fwasm-exceptions -mllvm -wasm-use-legacy-eh=false' \
	  CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS='-Lnative=$(WASI_LIB)/eh -Lnative=$(WASI_LIB) -lstatic=c++abi -lstatic=unwind -lstatic=wasi-emulated-process-clocks -lstatic=c' \
	  cargo build --locked --offline --release --lib --target wasm32-unknown-unknown --target-dir $(ENGINE_TARGET) $(BENCH_FEATURES)
	mkdir -p dist/$(patsubst web-%,%,$@)
	$(WASM_BINDGEN) --target web --out-name benchmark --out-dir dist/$(patsubst web-%,%,$@) $(ENGINE_TARGET)/wasm32-unknown-unknown/release/tilekit_dispatch_benchmark.wasm
