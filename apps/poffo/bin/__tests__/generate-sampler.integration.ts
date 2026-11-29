import {afterEach, beforeEach, expect, test} from 'vitest'
import {createHash} from 'node:crypto'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createDemoDocument, type PuppetParameterValueMap} from '@winter-love/puppet/player'
import {sampleVertices} from '@winter-love/puppet/sampler'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'poffo-sampler-'))
})
afterEach(async () => {
  await rm(directory, {force: true, recursive: true})
})
const moduleUrl = new URL('../generate-sampler.mjs', import.meta.url)
const generate = async (destination: string, manifest?: string) => {
  const code = `import {generateSampler} from ${JSON.stringify(moduleUrl.href)};
await generateSampler(process.argv[1], process.argv[2]);`
  await promisify(execFile)(process.execPath, [
    '--input-type=module',
    '-e',
    code,
    destination,
    ...(manifest === undefined ? [] : [manifest]),
  ])
}
const sdkManifest = new URL(
  '../../../../packages/puppet/dist/sampler-version.json',
  import.meta.url,
)

test('should produce a deterministic standalone evaluator matching the public engine', async () => {
  const output = join(directory, 'first')
  const repeated = join(directory, 'second')
  await generate(output)
  await generate(repeated)
  await Promise.all(
    ['sample.mjs', 'sample-version.json', 'sample-notices.txt'].map(async (name) => {
      const [first, second] = await Promise.all([
        readFile(join(output, name), 'utf8'),
        readFile(join(repeated, name), 'utf8'),
      ])
      expect(first).toBe(second)
    }),
  )
  const generated = await import(/* @vite-ignore */ pathToFileURL(join(output, 'sample.mjs')).href)
  const document = createDemoDocument()
  const poses: ReadonlyArray<PuppetParameterValueMap> = [
    {},
    {'angle-x': 30},
    {'angle-x': -15, 'angle-y': 20},
  ]
  for (const values of poses) {
    expect(generated.sampleVertices(document, values)).toEqual(sampleVertices(document, values))
  }
  const manifest = JSON.parse(await readFile(join(output, 'sample-version.json'), 'utf8'))
  const engine = JSON.parse(await readFile(sdkManifest, 'utf8'))
  expect(manifest.engineVersion).toBe(engine.version)
  expect(await readFile(join(output, 'sample-notices.txt'), 'utf8')).toContain('es-toolkit@')
})

test.each(['inputs', 'outputs'])(
  'should reject drift in the SDK %s before emitting a sampler',
  async (field) => {
    const manifest = JSON.parse(await readFile(sdkManifest, 'utf8'))
    manifest[field][0].sha256 = '0'.repeat(64)
    manifest.version = createHash('sha256')
      .update(JSON.stringify({inputs: manifest.inputs, outputs: manifest.outputs}))
      .digest('hex')
    const path = join(directory, 'version.json')
    await writeFile(path, JSON.stringify(manifest))
    await expect(generate(join(directory, 'out'), path)).rejects.toThrow('sampler-build-stale:')
  },
)

test('should reject a modified version manifest', async () => {
  const manifest = JSON.parse(await readFile(sdkManifest, 'utf8'))
  manifest.version = '0'.repeat(64)
  const path = join(directory, 'version.json')
  await writeFile(path, JSON.stringify(manifest))
  await expect(generate(join(directory, 'out'), path)).rejects.toThrow('sampler-version-mismatch:')
})
