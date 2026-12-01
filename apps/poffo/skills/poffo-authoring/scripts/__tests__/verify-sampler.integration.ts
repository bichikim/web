import {afterEach, beforeEach, expect, test} from 'vitest'
import {cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {verifySampler} from '../verify-sampler.mjs'

let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'poffo-sampler-integrity-'))
  await Promise.all(
    ['sample.mjs', 'sample-notices.txt', 'sample-version.json'].map((name) =>
      cp(new URL(`../${name}`, import.meta.url), join(directory, name)),
    ),
  )
})
afterEach(async () => {
  await rm(directory, {force: true, recursive: true})
})

test('should verify an exported evaluator without requiring a source checkout', async () => {
  const manifest = JSON.parse(await readFile(join(directory, 'sample-version.json'), 'utf8'))
  expect(await verifySampler(pathToFileURL(`${directory}/`))).toBe(manifest.engineVersion)
})

test.each(['sample.mjs', 'sample-notices.txt'])(
  'should reject a changed %s instead of evaluating with mismatched assets',
  async (name) => {
    await writeFile(join(directory, name), 'modified')
    await expect(verifySampler(pathToFileURL(`${directory}/`))).rejects.toThrow(
      `sampler-integrity-mismatch: ${name}`,
    )
  },
)
