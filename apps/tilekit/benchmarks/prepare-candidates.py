"""Record the exact sources and binaries used in the event experiment."""
from pathlib import Path
from os.path import relpath
import hashlib
import json

PACKAGE = Path(__file__).resolve().parent
manifest = PACKAGE.parent / 'web/wasi-assets.json'
wasi_assets = json.loads(manifest.read_text())
paths = [manifest, *(PACKAGE.parent / 'web' / name for name in wasi_assets),
         *PACKAGE.glob('dist/*/*.js'),
         *PACKAGE.glob('candidates/*/*'), *PACKAGE.glob('dist/events-*'),
         *PACKAGE.glob('dist/*-supported/*.wasm'), *PACKAGE.glob('dist/*-stress/*.wasm'),
         PACKAGE / 'build.rs', PACKAGE / 'src/lib.rs', PACKAGE / 'src/main.rs',
         PACKAGE / 'web/worker.js', PACKAGE / 'web/candidate-worker.js', PACKAGE / 'web/candidates.js', PACKAGE / 'web/candidate-jobs.js',
         PACKAGE / 'Cargo.toml', PACKAGE / 'Cargo.lock', PACKAGE / '../src/allocator.rs',
         PACKAGE / '../src/lib.rs', PACKAGE / 'contracts.rs', PACKAGE / 'publication-contracts.rs',
         PACKAGE / 'compare-candidates.py', PACKAGE / 'compare-focus.py', PACKAGE / 'compare-publication.py',
         PACKAGE / 'web/publication.js', PACKAGE / 'web-server.py',
         PACKAGE / 'web/second-click.js', PACKAGE / 'compare-second.py']
hashes = {relpath(path, PACKAGE): hashlib.sha256(path.read_bytes()).hexdigest()
          for path in sorted(paths) if path.is_file()}
(PACKAGE / 'dist/candidates.json').write_text(json.dumps(hashes, indent=2) + '\n')
