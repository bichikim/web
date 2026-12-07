/** @vitest-environment node */
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename, dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {expect, it, onTestFinished} from 'vitest'

it('should remove obsolete UI bundles without removing engine and game files', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'tilekit-ui-build-'))
  onTestFinished(() => rm(outDir, {force: true, recursive: true}))
  const obsolete = ['assets/dev-BAGC7Gkw.js', 'ui/retired-Hp7vJ5L_.js']
  const preserved = [
    'assets/dev-ABCDEF$1.js',
    'assets/terrain.luau',
    'assets/models/voxel/tree.glb',
    'assets/sounds/motor.wav',
    'engine/tilekit_bg.wasm',
    'wasi.js',
  ]
  await Promise.all(
    [...obsolete, ...preserved].map(async (name) => {
      const path = join(outDir, name)
      await mkdir(dirname(path), {recursive: true})
      await writeFile(path, name)
    }),
  )

  const result = await build({
    build: {outDir},
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    logLevel: 'silent',
  })

  if (Array.isArray(result) || !('output' in result)) {
    throw new Error('Expected a single Tilekit build output')
  }
  const currentUiFiles = result.output
    .filter(({fileName}) => dirname(fileName) === 'ui')
    .map(({fileName}) => basename(fileName))
    .toSorted()
  expect((await readdir(join(outDir, 'ui'))).toSorted()).toEqual(currentUiFiles)
  await expect(readFile(join(outDir, 'main.js'), 'utf8')).resolves.toContain('./ui/dev.js')
  await expect(readFile(join(outDir, obsolete[0]), 'utf8')).rejects.toMatchObject({code: 'ENOENT'})
  await Promise.all(
    preserved.map((name) => expect(readFile(join(outDir, name), 'utf8'), name).resolves.toBe(name)),
  )
})
