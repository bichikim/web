/** @vitest-environment node */
import {createHash} from 'node:crypto'
import {describe, expect, it} from 'vitest'
import {createWorkspace} from './fixtures/create-workspace.js'

const hash = (source: string) => createHash('sha256').update(source).digest('hex')

interface Metadata {
  engine_sha256: Record<string, string>
  runtime_sha256: Record<string, string>
}

describe('prepare.py', () => {
  it('should fingerprint both WASI sources and the exact copies shipped with each built variant', () => {
    const workspace = createWorkspace('prepare.py')
    workspace.write(
      'benchmarks/dist/stress/benchmark.js',
      "import * as wasi from 'wasi_snapshot_preview1'",
    )
    workspace.run()
    const metadata: Metadata = JSON.parse(workspace.read('benchmarks/dist/source.json'))
    for (const name of ['wasi.js', 'create-wasi.js']) {
      const source = workspace.read(`web/${name}`)
      expect(metadata.engine_sha256[`web/${name}`]).toBe(hash(source))
      for (const variant of ['supported', 'stress']) {
        const copy = workspace.read(`benchmarks/dist/${variant}/${name}`)
        expect(copy).toBe(source)
        expect(metadata.runtime_sha256[`${variant}/${name}`]).toBe(hash(copy))
      }
    }
    expect(workspace.read('benchmarks/dist/supported/benchmark.js')).toContain("from './wasi.js'")
  })

  it('should distinguish results when only the WASI clock implementation changes', () => {
    const workspace = createWorkspace('prepare.py')
    workspace.run()
    const before = workspace.read('benchmarks/dist/source.json')
    workspace.write('web/create-wasi.js', 'changed clock implementation')
    workspace.run()
    expect(workspace.read('benchmarks/dist/source.json')).not.toBe(before)
  })

  it('should update the source fingerprint when only a nested engine module changes', () => {
    const workspace = createWorkspace('prepare.py')
    const modulePath = 'src/script/components/tween.luau'
    workspace.write(modulePath, 'return 1')
    workspace.run()
    const before: Metadata = JSON.parse(workspace.read('benchmarks/dist/source.json'))
    workspace.write(modulePath, 'return 2')
    workspace.run()
    const after: Metadata = JSON.parse(workspace.read('benchmarks/dist/source.json'))
    expect(before.engine_sha256[modulePath]).toBe(hash('return 1'))
    expect(after.engine_sha256[modulePath]).toBe(hash('return 2'))
  })

  it('should copy and fingerprint an additional WASI module declared only in the manifest', () => {
    const workspace = createWorkspace('prepare.py')
    const manifest = JSON.stringify(['wasi.js', 'create-wasi.js', 'clock.js'])
    workspace.write('web/wasi-assets.json', manifest)
    workspace.write('web/clock.js', 'additional clock')
    workspace.run()
    const metadata: Metadata = JSON.parse(workspace.read('benchmarks/dist/source.json'))
    expect(workspace.read('benchmarks/dist/supported/clock.js')).toBe('additional clock')
    expect(metadata.engine_sha256['web/clock.js']).toBe(hash('additional clock'))
    expect(metadata.engine_sha256['web/wasi-assets.json']).toBe(hash(manifest))
    expect(metadata.runtime_sha256['supported/clock.js']).toBe(hash('additional clock'))
  })
})
