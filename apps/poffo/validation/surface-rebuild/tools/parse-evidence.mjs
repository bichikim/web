// @ts-check
import {z} from 'zod'

// Keep producer metadata: identity equality must still include fields beyond those used numerically.
const modelIdentity = z.looseObject({label: z.string(), sha256: z.string()})
const parameterValues = z.record(z.string(), z.number())
const pose = {values: parameterValues, view: z.string()}
const metrics = {duration: z.number(), presented: z.array(z.array(z.unknown()))}
const evidenceSchema = z.object({
  before: z.looseObject(metrics),
  captures: z.array(modelIdentity),
  cases: z.array(z.looseObject(pose)),
  current: z.looseObject({
    ...metrics,
    buffering: z.array(z.looseObject({status: z.string()})),
    files: z.array(modelIdentity),
  }),
  frames: z.array(z.looseObject({...pose, path: z.string()})),
  identity: z.looseObject({nativeSha256: z.string()}),
  modelSha256: z.string(),
  parity: z.looseObject({
    poses: z.number(),
    rows: z.array(
      z.looseObject({actualEqual: z.boolean(), maximumChannelDelta: z.number(), path: z.string()}),
    ),
  }),
  playback: z.looseObject({
    files: z.array(modelIdentity),
    samples: z.array(
      z.looseObject({
        actual: z.array(parameterValues),
        elapsed: z.number(),
        hash: z.union([z.number(), z.string()]).optional(),
      }),
    ),
  }),
})

/**
 * Parses file evidence without discarding producer metadata or deciding acceptance.
 * @param {unknown} value
 * @returns {import('./types').VerificationEvidence}
 */
export function parseEvidence(value) {
  return evidenceSchema.parse(value)
}
