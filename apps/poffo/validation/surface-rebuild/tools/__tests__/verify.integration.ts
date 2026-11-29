import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, expect, test} from 'vitest'
import {verify} from '../verify.mjs'
import {createEvidence, native} from './fixtures'

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, {force: true, recursive: true})))
})

async function createWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'poffo-verify-'))
  directories.push(root)
  const output = join(root, 'evidence')
  await Promise.all([
    mkdir(join(output, 'gui'), {recursive: true}),
    mkdir(join(root, 'output'), {recursive: true}),
  ])
  const evidence = createEvidence()
  const inputs = [
    [join(root, 'before.json'), evidence.before],
    [join(root, 'cases.json'), evidence.cases],
    [join(root, 'identity.json'), evidence.identity],
    [join(output, 'final.json'), evidence.current],
    [join(output, 'parity.json'), evidence.parity],
    [join(output, 'gui/frames.json'), evidence.frames],
    [join(output, 'gui/identity.json'), evidence.captures],
    [join(output, 'gui/sleeve-playback.json'), evidence.playback],
  ] as const
  await Promise.all(inputs.map(([path, value]) => writeFile(path, JSON.stringify(value))))
  await writeFile(join(root, 'output/model.poffo'), native)
  return {cases: join(root, 'cases.json'), output, reference: join(root, 'before.json'), root}
}

test('should read actual files and exclusively save the existing verification report', async () => {
  const config = await createWorkspace()
  await verify(config)
  const path = join(config.output, 'verification.json')
  const saved = await readFile(path, 'utf8')
  expect(JSON.parse(saved)).toEqual({
    allWorkers: true,
    baselineFps: [1 / 6, 1 / 6, 1 / 6],
    compositedFps: [1 / 6, 1 / 6, 1 / 6],
    exactPoses: true,
    modelSha256: createEvidence().modelSha256,
    playback: {distinctPixels: 2, duration: 18000, lastCloth: 0, peakCloth: 1, samples: 2},
    poses: 2,
  })
  await expect(verify(config)).rejects.toMatchObject({code: 'EEXIST'})
  expect(await readFile(path, 'utf8')).toBe(saved)
})

test('should reject a changed native model before writing a success report', async () => {
  const config = await createWorkspace()
  await writeFile(join(config.root, 'output/model.poffo'), 'changed model')
  await expect(verify(config)).rejects.toThrow('model')
  await expect(readFile(join(config.output, 'verification.json'))).rejects.toMatchObject({
    code: 'ENOENT',
  })
})

test('should reject malformed file evidence before writing a success report', async () => {
  const config = await createWorkspace()
  await writeFile(join(config.output, 'final.json'), JSON.stringify({duration: 'invalid'}))
  await expect(verify(config)).rejects.toThrow()
  await expect(readFile(join(config.output, 'verification.json'))).rejects.toMatchObject({
    code: 'ENOENT',
  })
})

test('should preserve missing-file failures without writing a success report', async () => {
  const config = await createWorkspace()
  await rm(config.cases)
  await expect(verify(config)).rejects.toMatchObject({code: 'ENOENT'})
  await expect(readFile(join(config.output, 'verification.json'))).rejects.toMatchObject({
    code: 'ENOENT',
  })
})
