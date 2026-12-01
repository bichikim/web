import {afterEach, beforeEach, expect, test} from 'vitest'
import {execFile} from 'node:child_process'
import {access, mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {promisify} from 'node:util'

let distribution: string
beforeEach(async () => {
  distribution = await mkdtemp(join(tmpdir(), 'poffo-frontend-'))
})
afterEach(async () => {
  await rm(distribution, {force: true, recursive: true})
})

test('should preserve backend resources while replacing only generated GUI files', async () => {
  const fixture = {
    'assets/bundle.js': 'module',
    'cli/main.js': 'CLI',
    'desktop/stale.txt': 'old',
    'index.html': 'GUI',
    'skills/model.poffo': 'reference',
    'tracking/model.wasm': 'wasm',
  }
  await Promise.all(
    Object.entries(fixture).map(async ([path, content]) => {
      const target = join(distribution, path)
      await mkdir(dirname(target), {recursive: true})
      await writeFile(target, content)
    }),
  )
  const moduleUrl = new URL('../../bin/prepare-frontend.mjs', import.meta.url)
  const code = [
    `import {prepareFrontend} from ${JSON.stringify(moduleUrl.href)};`,
    'await prepareFrontend(process.argv[1]);',
  ].join('\n')
  const run = () =>
    promisify(execFile)(process.execPath, ['--input-type=module', '-e', code, distribution], {
      timeout: 10_000,
    })
  await run()
  await writeFile(join(distribution, 'assets/bundle.js'), 'updated')
  await run()
  expect(await readdir(join(distribution, 'desktop'))).toEqual(['assets', 'index.html', 'tracking'])
  expect(await readFile(join(distribution, 'desktop/assets/bundle.js'), 'utf8')).toBe('updated')
  expect(await readFile(join(distribution, 'desktop/tracking/model.wasm'), 'utf8')).toBe('wasm')
  expect(await readFile(join(distribution, 'skills/model.poffo'), 'utf8')).toBe('reference')
  expect(await readFile(join(distribution, 'cli/main.js'), 'utf8')).toBe('CLI')
  await expect(access(join(distribution, 'desktop/stale.txt'))).rejects.toMatchObject({
    code: 'ENOENT',
  })
})
