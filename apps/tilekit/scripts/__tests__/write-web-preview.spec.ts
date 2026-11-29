/** @vitest-environment node */
import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect, it, onTestFinished} from 'vitest'

it('should copy every asset from the shared WASI manifest into the web preview', () => {
  const root = mkdtempSync(join(tmpdir(), 'tilekit-web-assets-'))
  onTestFinished(() => rmSync(root, {force: true, recursive: true}))
  mkdirSync(join(root, 'web'))
  mkdirSync(join(root, 'scripts'))
  const assets = ['wasi.js', 'create-wasi.js', 'clock.js']
  const modules = ['main.js', 'dev.js', 'screen.js', ...assets]
  writeFileSync(join(root, 'web/wasi-assets.json'), JSON.stringify(assets))
  for (const name of modules) {
    writeFileSync(join(root, 'web', name), `// ${name}`)
  }
  writeFileSync(join(root, 'web/index.html'), '<style data-unocss></style>')
  writeFileSync(
    join(root, 'scripts/write-web-preview.mjs'),
    readFileSync(new URL('../write-web-preview.mjs', import.meta.url)),
  )
  writeFileSync(
    join(root, 'build.mjs'),
    `import {writeWebPreview} from './scripts/write-web-preview.mjs';
await writeWebPreview({generate: async () => ({css: '/* generated */'})});
`,
  )
  const result = spawnSync(process.execPath, [join(root, 'build.mjs')], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  for (const name of modules) {
    expect(existsSync(join(root, 'dist', name)), name).toBe(true)
    expect(readFileSync(join(root, 'dist', name), 'utf8')).toBe(`// ${name}`)
  }
  expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toBe(
    '<style data-unocss>/* generated */</style>',
  )
})
