import fs from 'node:fs/promises'
import {dirname, extname, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {sampleVertices} from './sample.mjs'
import {verifySampler} from './verify-sampler.mjs'
import {samplingDocument} from './sampling-document.mjs'

await verifySampler()

const [configFile, candidateFile, outputFile] = process.argv.slice(2)
if (!configFile || !candidateFile || !outputFile) {
  throw Error(
    'Usage: check-surface.mjs <neutral-check-config.json> <candidate.json|poffo> <report.json>',
  )
}
const configPath = resolve(configFile)
const directory = dirname(configPath)
const read = async (path) => JSON.parse(await fs.readFile(resolve(directory, path)))
const config = await read(configPath)
const {parseDocumentBlob, parseDocumentValue} = await import(
  pathToFileURL(resolve(directory, config.runtime)).href
)
const load = async (path) => {
  const file = resolve(directory, path)
  const result =
    extname(file) === '.poffo'
      ? await parseDocumentBlob({source: new Blob([await fs.readFile(file)])})
      : parseDocumentValue(JSON.parse(await fs.readFile(file)))
  if (!result.ok) {
    throw Error(`Document parse failed: ${file}`)
  }
  return result.document
}
const [before, after, original, regions] = await Promise.all([
  load(config.input),
  load(resolve(candidateFile)),
  load(config.reference),
  read(config.regions),
])
const mutable = new Map(regions.regions.map((row) => [row.id, new Set(row.mutableVertices)]))
const canonical = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const canonicalPart = (part) => ({
  ...part,
  mesh: {
    ...part.mesh,
    boundaryLoops: part.mesh.boundaryLoops?.map((loop) => {
      const start = loop.indexOf(Math.min(...loop))
      return [...loop.slice(start), ...loop.slice(0, start)]
    }),
  },
})
// Compare one part at a time so texture data is never duplicated for the whole document.
const preserved = Object.fromEntries(
  Object.keys(before)
    .filter((key) => key !== 'parameterBindings' && before[key] !== undefined)
    .map((key) => [
      key,
      key === 'parts'
        ? before.parts.length === after.parts.length &&
          before.parts.every((part, index) =>
            isDeepStrictEqual(
              canonical(canonicalPart(part)),
              canonical(canonicalPart(after.parts[index])),
            ),
          )
        : isDeepStrictEqual(canonical(before[key]), canonical(after[key])),
    ]),
)
const {anchors} = config
const profileGaps = config.profileRows
  .slice(1)
  .map((row, index) => row.y - config.profileRows[index].y)
if (profileGaps.some((gap) => !Number.isFinite(gap) || gap <= 0)) {
  throw Error('invalid-config: profile rows must have increasing finite heights')
}
const source = samplingDocument(
  original,
  anchors.map((anchor) => anchor.source.id),
)
const pointAt = (vertices, location) =>
  location.triangle.reduce(
    (sum, vertex, weight) =>
      sum.map(
        (coordinate, axis) =>
          coordinate + vertices[vertex * 2 + axis] * location.barycentric[weight],
      ),
    [0, 0],
  )
const deltaAt = (posed, zero, loc) =>
  pointAt(posed.get(loc.id), loc.location ?? loc).map(
    (value, index) => value - pointAt(zero.get(loc.id), loc.location ?? loc)[index],
  )
const maximum = (values) => Math.max(0, ...values)
const area = (vertices, first, second, third) =>
  (vertices[second * 2] - vertices[first * 2]) *
    (vertices[third * 2 + 1] - vertices[first * 2 + 1]) -
  (vertices[second * 2 + 1] - vertices[first * 2 + 1]) * (vertices[third * 2] - vertices[first * 2])
const MAXIMUM_CACHED_POSES = 8
const cached = (doc) => {
  const cache = new Map()
  return (values) => {
    const key = JSON.stringify(values)
    const existing = cache.get(key)
    const world = existing ?? sampleVertices(doc, values)
    cache.delete(key)
    cache.set(key, world)
    if (cache.size > MAXIMUM_CACHED_POSES) {
      cache.delete(cache.keys().next().value)
    }
    return world
  }
}
const MAXIMUM_EXAMPLES = 8
const worst = (rows, key) =>
  rows.toSorted((left, right) => right[key] - left[key]).slice(0, MAXIMUM_EXAMPLES)
const retainWorst = (rows, row, key) => worst([...rows, row], key)
const at = cached(after)
const sourceAt = cached(source)
const noX = (values) => ({...values, [config.controls.x.target]: 0})
const sourceValues = (values) =>
  Object.fromEntries(
    Object.values(config.controls).map((control) => [control.source, values[control.target] ?? 0]),
  )
let maximumNonXCoordinateError = 0
let maximumProtectedCoordinateError = 0
let newTriangleFlips = 0
let minimumBodyAreaRatio = 1
let maximumXResponse = 0
const bodyIds = new Set(config.bodyPartIds)
const TRIANGLE_SIZE = 3
const AREA_EPSILON = 1e-7
const PERCENTAGE_SCALE = 100
const PROFILE_DISTANCE = 20
for (const values of config.geometryPoses) {
  const old = sampleVertices(before, values)
  const world = at(values)
  for (const part of before.parts) {
    const oldV = old.get(part.id)
    const newV = world.get(part.id)
    if (oldV.length !== newV?.length) {
      throw Error(`Vertex count differs: ${part.id}`)
    }
    for (let index = 0; index < oldV.length; index += 1) {
      if (!Number.isFinite(newV[index])) {
        throw Error(`Non-finite vertex: ${part.id}`)
      }
      const error = Math.abs(newV[index] - oldV[index])
      if (!values[config.controls.x.target]) {
        maximumNonXCoordinateError = Math.max(maximumNonXCoordinateError, error)
      }
      if (!mutable.get(part.id)?.has(Math.floor(index / 2))) {
        maximumProtectedCoordinateError = Math.max(maximumProtectedCoordinateError, error)
      }
      if (values[config.controls.x.target]) {
        maximumXResponse = Math.max(maximumXResponse, error)
      }
    }
    for (let index = 0; index < part.mesh.indices.length; index += TRIANGLE_SIZE) {
      const ids = part.mesh.indices.slice(index, index + TRIANGLE_SIZE)
      const rest = area(part.mesh.vertices, ...ids)
      const prior = area(oldV, ...ids)
      const next = area(newV, ...ids)
      if (rest * prior > AREA_EPSILON && rest * next <= 0) {
        newTriangleFlips += 1
      }
      if (bodyIds.has(part.id) && Math.abs(rest) > AREA_EPSILON) {
        minimumBodyAreaRatio = Math.min(minimumBodyAreaRatio, next / rest)
      }
    }
  }
}
const relative = (world, zero, side) => {
  const deltas = anchors.map((left) => deltaAt(world, zero, left[side]))
  const {width} = anchors.find((left) => left.role === config.commonReferenceRole)[side]
  return deltas
    .slice(1)
    .map((part) =>
      part.map((value, index) => ((value - deltas[0][index]) / width) * PERCENTAGE_SCALE),
    )
}
let maximumSourceError = 0
let sourceComparisons = []
for (const values of config.sourcePoses) {
  const baseline = noX(values)
  const src = relative(sourceAt(sourceValues(values)), sourceAt(sourceValues(baseline)), 'source')
  const target = relative(at(values), at(baseline), 'target')
  const comparison = {
    candidate: target,
    maximumErrorPercentagePoints: maximum(
      src.flatMap((part, index) =>
        part.map((value, axis) => Math.abs(value - target[index][axis])),
      ),
    ),
    source: src,
    values,
  }
  maximumSourceError = Math.max(maximumSourceError, comparison.maximumErrorPercentagePoints)
  sourceComparisons = retainWorst(sourceComparisons, comparison, 'maximumErrorPercentagePoints')
}
let contacts = []
let maximumContactDifference = 0
for (const values of config.contactPoses) {
  const world = at(values)
  const zero = at(noX(values))
  for (const probe of config.contacts) {
    const deltas = probe.locations.map((loc) => deltaAt(world, zero, loc))
    const contact = {
      difference: Math.hypot(...deltas[1].map((value, index) => value - deltas[0][index])),
      ids: probe.locations.map((location) => location.id),
      point: probe.point,
      values,
    }
    maximumContactDifference = Math.max(maximumContactDifference, contact.difference)
    contacts = retainWorst(contacts, contact, 'difference')
  }
}
const profiles = config.profilePoses.map((values) => {
  const world = at(values)
  const zero = at(noX(values))
  const [bust] = deltaAt(world, zero, anchors[0].target)
  const {width} = anchors.find((left) => left.role === config.commonReferenceRole).target
  const rows = config.profileRows.map((row) => ({
    relativePercentage:
      ((row.locations.reduce((sum, loc) => sum + deltaAt(world, zero, loc)[0] * loc.weight, 0) -
        bust) /
        width) *
      PERCENTAGE_SCALE,
    y: row.y,
  }))
  return {
    maximumStepPercentagePoints: maximum(
      rows
        .slice(1)
        .map(
          (row, index) =>
            (Math.abs(row.relativePercentage - rows[index].relativePercentage) * PROFILE_DISTANCE) /
            profileGaps[index],
        ),
    ),
    maximumUnderbustRelativePercentage: maximum(
      rows
        .filter((row) => row.y <= config.underbustY)
        .map((row) => Math.abs(row.relativePercentage)),
    ),
    rows,
    values,
  }
})
let maximumOverlapDifference = 0
for (const values of config.profilePoses) {
  const world = at(values)
  const zero = at(noX(values))
  for (const probe of config.overlapContacts) {
    const deltas = probe.locations.map((loc) => deltaAt(world, zero, loc))
    maximumOverlapDifference = Math.max(
      maximumOverlapDifference,
      Math.hypot(...deltas[1].map((value, index) => value - deltas[0][index])),
    )
  }
}
const metrics = {
  maximumNonXCoordinateError,
  maximumOverlapDifferenceModelUnits: maximumOverlapDifference,
  maximumProfileStepPer20UnitsPercentagePoints: maximum(
    profiles.map((profile) => profile.maximumStepPercentagePoints),
  ),
  maximumProtectedCoordinateError,
  maximumSharedAttachmentDifference: maximumContactDifference,
  maximumSourceRelativeErrorPercentagePoints: maximumSourceError,
  maximumUnderbustRelativePercentage: maximum(
    profiles.map((profile) => profile.maximumUnderbustRelativePercentage),
  ),
  maximumXResponse,
  minimumBodyAreaRatio,
  newTriangleFlips,
}
const checks = {
  ...Object.fromEntries(
    Object.entries(config.limits).map(([key, limit]) => [key, metrics[key] <= limit]),
  ),
  authoredResponse: maximumXResponse > 1,
  positiveBodyOrientation: minimumBodyAreaRatio > 0,
  preserved: Object.values(preserved).every(Boolean),
}
const report = {
  checks,
  counts: {
    contactPoses: config.contactPoses.length,
    contacts: config.contacts.length,
    geometry: config.geometryPoses.length,
    reference: config.sourcePoses.length,
  },
  limits: [
    'CPU triangle/deformer evaluation.',
    'Source motion is computed from original native and neutral correspondence;',
    'no authored target answer poses are loaded.',
    'This does not replace actual WebGL, continuous playback or user acceptance.',
  ].join(' '),
  metrics,
  pass: Object.values(checks).every(Boolean),
  preserved,
  profiles,
  worstContacts: worst(contacts, 'difference'),
  worstSource: worst(sourceComparisons, 'maximumErrorPercentagePoints'),
}
await fs.writeFile(resolve(outputFile), `${JSON.stringify(report, null, 2)}\n`)
console.log(
  JSON.stringify(
    {
      checks,
      counts: report.counts,
      metrics,
      pass: report.pass,
      worstContacts: report.worstContacts.slice(0, 2),
      worstSource: report.worstSource.slice(0, 1),
    },
    null,
    2,
  ),
)
if (!report.pass) {
  process.exitCode = 1
}
