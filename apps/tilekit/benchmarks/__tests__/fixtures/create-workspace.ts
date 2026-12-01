import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {onTestFinished} from 'vitest'

export function createWorkspace(script: 'prepare.py' | 'prepare-candidates.py') {
  const root = mkdtempSync(join(tmpdir(), 'tilekit-metadata-'))
  onTestFinished(() => rmSync(root, {force: true, recursive: true}))
  const engine = join(root, 'engine')
  const packagePath = join(engine, 'benchmarks')
  const write = (path: string, source: string) => {
    const target = join(engine, path)
    mkdirSync(dirname(target), {recursive: true})
    writeFileSync(target, source)
  }
  const source = readFileSync(new URL(`../../${script}`, import.meta.url), 'utf8')
  write(`benchmarks/${script}`, source)
  for (const name of [
    'src/script.rs',
    'src/script/events.rs',
    'src/script/dispatch.luau',
    'src/script/compact.luau',
    'Cargo.toml',
    'Cargo.lock',
    'web/wasi.js',
    'web/create-wasi.js',
  ]) {
    write(name, name)
  }
  for (const version of ['reference', 'previous', 'baseline']) {
    for (const name of ['script.rs', 'events.rs', 'dispatch.luau']) {
      write(`benchmarks/${version}/${name}`, `${version}/${name}`)
    }
  }
  write('web/wasi-assets.json', JSON.stringify(['wasi.js', 'create-wasi.js']))
  write('benchmarks/web/index.html', '<html></html>')
  write('benchmarks/dist/supported/benchmark.js', "import * as wasi from 'wasi_snapshot_preview1'")
  const run = () => {
    const result = spawnSync('python3', [join(packagePath, script)], {
      encoding: 'utf8',
      timeout: 10_000,
    })
    if (result.error !== undefined) {
      throw result.error
    }
    if (result.status !== 0) {
      throw new Error(result.stderr)
    }
  }
  const read = (path: string) => readFileSync(join(engine, path), 'utf8')
  return {engine, packagePath, read, run, write}
}
