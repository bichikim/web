/** @vitest-environment node */
import {createHash} from 'node:crypto'
import {describe, expect, it} from 'vitest'
import {createWorkspace} from './fixtures/create-workspace.js'

const hash = (source: string) => createHash('sha256').update(source).digest('hex')

describe('prepare-candidates.py', () => {
  it('should identify the actual candidate runtime even when it differs from current sources', () => {
    const workspace = createWorkspace('prepare-candidates.py')
    workspace.write('benchmarks/dist/prepared-supported/wasi.js', 'copied adapter')
    workspace.write('benchmarks/dist/prepared-supported/create-wasi.js', 'copied runtime')
    workspace.run()
    const metadata: Record<string, string> = JSON.parse(
      workspace.read('benchmarks/dist/candidates.json'),
    )
    expect(metadata['dist/prepared-supported/wasi.js']).toBe(hash('copied adapter'))
    expect(metadata['dist/prepared-supported/create-wasi.js']).toBe(hash('copied runtime'))
    expect(metadata['../web/create-wasi.js']).toBe(hash('web/create-wasi.js'))
  })

  it('should distinguish candidate results when only a deployed WASI module changes', () => {
    const workspace = createWorkspace('prepare-candidates.py')
    workspace.write('benchmarks/dist/prepared-supported/create-wasi.js', 'old deployed runtime')
    workspace.run()
    const before = workspace.read('benchmarks/dist/candidates.json')
    workspace.write('benchmarks/dist/prepared-supported/create-wasi.js', 'new deployed runtime')
    workspace.run()
    expect(workspace.read('benchmarks/dist/candidates.json')).not.toBe(before)
  })
  it('should follow the shared source manifest and retain historical deployed module names', () => {
    const workspace = createWorkspace('prepare-candidates.py')
    const manifest = JSON.stringify(['wasi.js', 'create-wasi.js', 'clock.js'])
    workspace.write('web/wasi-assets.json', manifest)
    workspace.write('web/clock.js', 'current clock')
    workspace.write('benchmarks/dist/prepared-supported/old-clock.js', 'historical clock')
    workspace.run()
    const metadata: Record<string, string> = JSON.parse(
      workspace.read('benchmarks/dist/candidates.json'),
    )
    expect(metadata['../web/clock.js']).toBe(hash('current clock'))
    expect(metadata['../web/wasi-assets.json']).toBe(hash(manifest))
    expect(metadata['dist/prepared-supported/old-clock.js']).toBe(hash('historical clock'))
  })
})
