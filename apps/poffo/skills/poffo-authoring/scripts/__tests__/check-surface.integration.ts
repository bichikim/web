import {afterEach, beforeEach, expect, test} from 'vitest'
import {execFile} from 'node:child_process'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {createDemoDocument} from '@winter-love/puppet/player'

const execute = promisify(execFile)
const script = fileURLToPath(new URL('../check-surface.mjs', import.meta.url))
let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'poffo-surface-'))
})
afterEach(async () => {
  await rm(directory, {force: true, recursive: true})
})

test.each([1, 20, 240, 0, -1])(
  'should validate a per-20-unit profile with %s-unit row spacing',
  async (spacing) => {
    const candidate = createDemoDocument()
    const input = {...candidate, parameterBindings: []}
    const id = candidate.parts[0]!.id
    const location = (fraction: number) => ({
      barycentric: [1 - fraction, 0, fraction],
      triangle: [0, 1, 4],
    })
    const anchor = {id, location: location(0), width: 640}
    const config = {
      anchors: [
        {role: 'bust', source: anchor, target: anchor},
        {
          role: 'waist',
          source: {...anchor, location: location(1)},
          target: {...anchor, location: location(1)},
        },
      ],
      bodyPartIds: [id],
      commonReferenceRole: 'bust',
      contactPoses: [],
      contacts: [],
      controls: {x: {source: 'angle-x', target: 'angle-x'}},
      geometryPoses: [{'angle-x': 0}, {'angle-x': 30}],
      input: 'input.json',
      limits: {maximumProfileStepPer20UnitsPercentagePoints: 0.5},
      overlapContacts: [],
      profilePoses: [{'angle-x': 30}],
      profileRows: [
        {locations: [{id, ...location(0), weight: 1}], y: 0},
        {locations: [{id, ...location(spacing / 240), weight: 1}], y: spacing},
      ],
      reference: 'candidate.json',
      regions: 'regions.json',
      runtime: fileURLToPath(
        new URL('../../../../../../packages/puppet/dist/player.js', import.meta.url),
      ),
      sourcePoses: [{'angle-x': 30}],
      underbustY: 0,
    }
    await Promise.all(
      Object.entries({
        'candidate.json': candidate,
        'config.json': config,
        'input.json': input,
        'regions.json': {regions: [{id, mutableVertices: [0, 1, 2, 3, 4]}]},
      }).map(([name, value]) => writeFile(join(directory, name), JSON.stringify(value))),
    )
    const report = join(directory, 'report.json')
    const checked = execute(process.execPath, [
      script,
      join(directory, 'config.json'),
      join(directory, 'candidate.json'),
      report,
    ])
    if (spacing <= 0) {
      await expect(checked).rejects.toThrow(
        'invalid-config: profile rows must have increasing finite heights',
      )
      return
    }
    await expect(checked).rejects.toMatchObject({code: 1})
    const result = JSON.parse(await readFile(report, 'utf8'))
    expect(result.metrics.maximumProfileStepPer20UnitsPercentagePoints).toBeCloseTo(5 / 6, 5)
    expect(result.checks.maximumProfileStepPer20UnitsPercentagePoints).toBe(false)
    expect(result.pass).toBe(false)
  },
)

test.each(['unchanged', 'rotated-boundary', 'changed-texture', 'removed-metadata'])(
  'should preserve the surface report contract for %s input',
  async (variant) => {
    const candidate = createDemoDocument()
    const input = {
      ...candidate,
      parameterBindings: [],
      ...(variant === 'removed-metadata' ? {colorComposition: 'cubism'} : {}),
    }
    const id = candidate.parts[0]!.id
    const location = (fraction: number) => ({
      barycentric: [1 - fraction, 0, fraction],
      id,
      triangle: [0, 1, 4],
    })
    const anchor = {...location(0), width: 640}
    const poses = [0, 15, 30, -30].map((value) => ({'angle-x': value}))
    const config = {
      anchors: [
        {role: 'bust', source: anchor, target: anchor},
        {role: 'waist', source: {...location(1), width: 640}, target: {...location(1), width: 640}},
      ],
      bodyPartIds: [id],
      commonReferenceRole: 'bust',
      contactPoses: poses,
      contacts: Array.from({length: 12}, (_, index) => ({
        locations: [location(0), location(1)],
        point: [index, 0],
      })),
      controls: {x: {source: 'angle-x', target: 'angle-x'}},
      geometryPoses: poses,
      input: 'input.json',
      limits: {maximumProfileStepPer20UnitsPercentagePoints: 1},
      overlapContacts: [{locations: [location(0), location(1)]}],
      profilePoses: poses,
      profileRows: [0, 20, 240].map((height) => ({
        locations: [{...location(height / 240), weight: 1}],
        y: height,
      })),
      reference: 'candidate.json',
      regions: 'regions.json',
      runtime: fileURLToPath(
        new URL('../../../../../../packages/puppet/dist/player.js', import.meta.url),
      ),
      sourcePoses: poses,
      underbustY: 20,
    }
    await Promise.all(
      Object.entries({
        'candidate.json': candidate,
        'config.json': config,
        'input.json': input,
        'regions.json': {regions: [{id, mutableVertices: [0, 1, 2, 3, 4]}]},
      }).map(([name, value]) => writeFile(join(directory, name), JSON.stringify(value))),
    )
    const modified = {
      ...candidate,
      parts: candidate.parts.map((part) => ({
        ...part,
        ...(variant === 'changed-texture' ? {texture: candidate.parts[1]!.texture} : {}),
        mesh: {
          ...part.mesh,
          boundaryLoops: part.mesh.boundaryLoops?.map((loop) =>
            variant === 'rotated-boundary' ? [...loop.slice(1), loop[0]!] : loop,
          ),
        },
      })),
    }
    await writeFile(join(directory, 'candidate.json'), JSON.stringify(modified))
    const report = join(directory, 'report.json')
    const checked = execute(process.execPath, [
      script,
      join(directory, 'config.json'),
      join(directory, 'candidate.json'),
      report,
    ])
    if (variant === 'changed-texture' || variant === 'removed-metadata') {
      await expect(checked).rejects.toMatchObject({code: 1})
    } else {
      await checked
    }
    const result = JSON.parse(await readFile(report, 'utf8'))
    expect(result.preserved.parts).toBe(variant !== 'changed-texture')
    if (variant === 'removed-metadata') {
      expect(result.preserved.colorComposition).toBe(false)
    }
    if (variant === 'unchanged') {
      expect(result).toMatchSnapshot('complete surface report')
    }
  },
)
