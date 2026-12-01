from pathlib import Path
import hashlib
import json
import os
import shutil

package = Path(__file__).resolve().parent
engine = package.parent
wasi_assets = json.loads((engine / 'web/wasi-assets.json').read_text())
runtime_hashes = {}
for variant in ('supported', 'stress', 'before-supported', 'before-stress'):
    destination = package / 'dist' / variant
    binding = destination / 'benchmark.js'
    if not binding.exists():
        continue
    # Only module specifiers change; the Wasm import-object key remains the WASI ABI name.
    source = (binding.read_text()
              .replace("from 'wasi_snapshot_preview1'", "from './wasi.js'")
              .replace('from "wasi_snapshot_preview1"', 'from "./wasi.js"'))
    binding.write_text(source)
    for name in wasi_assets:
        runtime = destination / name
        shutil.copy2(engine / 'web' / name, runtime)
        runtime_hashes[str(runtime.relative_to(package / 'dist'))] = hashlib.sha256(runtime.read_bytes()).hexdigest()
for source in (package / 'web').iterdir():
    shutil.copy2(source, package / 'dist' / source.name)
script_modules = sorted(
    path.relative_to(engine).as_posix()
    for path in (engine / 'src/script').rglob('*')
    if path.is_file() and path.suffix in ('.rs', '.luau')
)
paths = ['src/script.rs', *script_modules, 'Cargo.toml', 'Cargo.lock', 'web/wasi-assets.json', *(f'web/{name}' for name in wasi_assets)]
metadata = {'runtime_sha256': runtime_hashes,
            'reference_sha256': {name: hashlib.sha256((package / 'reference' / name).read_bytes()).hexdigest() for name in ['script.rs', 'events.rs', 'dispatch.luau']},
            'reference': os.environ.get('BENCH_REFERENCE', 'baseline'),
            'previous_sha256': {name: hashlib.sha256((package / 'previous' / name).read_bytes()).hexdigest() for name in ['script.rs', 'events.rs']},
            'engine_sha256': {name: hashlib.sha256((engine / name).read_bytes()).hexdigest() for name in paths},
            'baseline_sha256': {name: hashlib.sha256((package / 'baseline' / name).read_bytes()).hexdigest() for name in ['script.rs', 'events.rs']}}
(package / 'dist/source.json').write_text(json.dumps(metadata, indent=2) + '\n')
