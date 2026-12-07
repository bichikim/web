SHELL := /bin/bash
WASM_BINDGEN ?= wasm-bindgen
LUAU_LSP ?= luau-lsp
LUAU_FILES ?= assets/block.luau assets/maps.luau assets/town/shop.luau
PORT ?= 3410
WASI_LIB = $(WASI_SDK_PATH)/share/wasi-sysroot/lib/wasm32-wasip1
ENGINE_OUT ?= dist/engine
VOXEL_DEMO_MODELS := $(patsubst %,dist/assets/models/voxel/vending-%.glb,32 64 96)
VOXEL_RECIPES := $(filter-out assets/voxel/vending.json,$(wildcard assets/voxel/*.json assets/voxel/*/*.json))
VOXEL_PROJECT_MODELS := $(patsubst assets/voxel/%.json,dist/assets/models/voxel/%.glb,$(VOXEL_RECIPES))

.PHONY: web engine web-ui assets voxel-demo dev serve test check-luau

web: engine web-ui assets

check-luau:
	"$(LUAU_LSP)" analyze --platform=standard --definitions=@tilekit=types/engine.d.luau $(LUAU_FILES)

engine:
	@test -x "$(WASI_SDK_PATH)/bin/clang" || { echo 'Set WASI_SDK_PATH to WASI SDK 34.'; exit 1; }
	env CC_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/clang" \
	  CXX_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/clang++" \
	  AR_wasm32_unknown_unknown="$(WASI_SDK_PATH)/bin/llvm-ar" \
	  CXXSTDLIB_wasm32_unknown_unknown=c++ \
	  CFLAGS_wasm32_unknown_unknown=--target=wasm32-wasip1 \
	  LUAU_CXXFLAGS='--target=wasm32-wasip1 -fexceptions -fwasm-exceptions -mllvm -wasm-use-legacy-eh=false' \
	  CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS='-Lnative=$(WASI_LIB)/eh -Lnative=$(WASI_LIB) -lstatic=c++abi -lstatic=unwind -lstatic=wasi-emulated-process-clocks -lstatic=c' \
	  cargo build --locked --release --target wasm32-unknown-unknown
	mkdir -p "$(ENGINE_OUT)"
	$(WASM_BINDGEN) --target web --out-name tilekit --out-dir "$(ENGINE_OUT)" target/wasm32-unknown-unknown/release/tilekit.wasm

web-ui:
	pnpm exec vite build
	pnpm exec node --input-type=module -e \
	  'import {createGenerator, presetMini} from "unocss"; import {writeWebPreview} from "./scripts/write-web-preview.mjs"; await writeWebPreview(await createGenerator({presets: [presetMini()]}));'

assets: voxel-demo
	mkdir -p dist/assets/sounds dist/assets/models
	node --input-type=module -e 'import {syncLuauAssets} from "./scripts/luau-assets.mjs"; await syncLuauAssets();'
	cp -R assets/sounds/. dist/assets/sounds/
	cp -R assets/models/. dist/assets/models/

voxel-demo: $(VOXEL_DEMO_MODELS) $(VOXEL_PROJECT_MODELS)

dist/assets/models/voxel/vending-%.glb: assets/voxel/vending.json scripts/bake-voxel.py
	python3 scripts/bake-voxel.py "$<" "$@" --resolution "$*"

dist/assets/models/voxel/%.glb: assets/voxel/%.json scripts/bake-voxel.py
	python3 scripts/bake-voxel.py "$<" "$@"

dev: web
	WASI_SDK_PATH="$(WASI_SDK_PATH)" WASM_BINDGEN="$(WASM_BINDGEN)" node scripts/dev.mjs "$(PORT)"

serve:
	python3 -m http.server $(PORT) --bind 127.0.0.1 --directory dist

test:
	cargo test --locked --lib
