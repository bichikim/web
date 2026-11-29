/** @vitest-environment node */
import {expect, expectTypeOf, it} from 'vitest'
import {evaluateEvidence} from '../evaluate-evidence.mjs'
import type {PlaybackSample, VerificationEvidence, VerificationReport} from '../types'
import {createEvidence} from './fixtures'

it('should return the existing report deterministically without modifying evidence', () => {
  const evidence = createEvidence()
  const original = structuredClone(evidence)
  const report = evaluateEvidence(evidence)
  expect(report).toEqual({
    allWorkers: true,
    baselineFps: [1 / 6, 1 / 6, 1 / 6],
    compositedFps: [1 / 6, 1 / 6, 1 / 6],
    exactPoses: true,
    modelSha256: evidence.modelSha256,
    playback: {distinctPixels: 2, duration: 18000, lastCloth: 0, peakCloth: 1, samples: 2},
    poses: 2,
  })
  expect(evaluateEvidence(evidence)).toEqual(report)
  expect(evidence).toEqual(original)
  expectTypeOf(evaluateEvidence).parameter(0).toEqualTypeOf<VerificationEvidence>()
  expectTypeOf(report).toEqualTypeOf<VerificationReport>()
})

it('should omit uncaptured samples from the distinct pixel count while retaining playback duration', () => {
  const evidence = createEvidence()
  const uncaptured: PlaybackSample = {actual: [{}, {}, {'cloth-test': 0}], elapsed: 19000}
  const report = evaluateEvidence({
    ...evidence,
    playback: {...evidence.playback, samples: [...evidence.playback.samples, uncaptured]},
  })
  expect(report.playback).toEqual({
    distinctPixels: 2,
    duration: 19000,
    lastCloth: 0,
    peakCloth: 1,
    samples: 3,
  })
})

interface RejectedEvidence {
  readonly name: string
  readonly transform: (evidence: VerificationEvidence) => VerificationEvidence
  readonly error: string
}

const rejected: ReadonlyArray<RejectedEvidence> = [
  {
    error: 'capture',
    name: 'incomplete captures even when all recorded pixels match',
    transform: (evidence) => ({
      ...evidence,
      parity: {...evidence.parity, poses: 1, rows: evidence.parity.rows.slice(0, 1)},
    }),
  },
  {
    error: 'model',
    name: 'matching playback and benchmark hashes for a different candidate',
    transform: (evidence) => {
      const files = evidence.current.files.map((file, index) =>
        index === 2 ? {...file, sha256: 'stale candidate'} : file,
      )
      return {
        ...evidence,
        current: {...evidence.current, files},
        playback: {...evidence.playback, files},
      }
    },
  },
  {
    error: 'model',
    name: 'static captures from a different model',
    transform: (evidence) => ({
      ...evidence,
      captures: evidence.captures.map((file) => ({...file, sha256: 'different capture'})),
    }),
  },
  {
    error: 'Worker',
    name: 'missing Worker evidence',
    transform: (evidence) => ({...evidence, current: {...evidence.current, buffering: []}}),
  },
  {
    error: 'pose',
    name: 'captures of different poses with matching counts and pixels',
    transform: (evidence) => ({
      ...evidence,
      cases: [{values: {'face-x': 30}, view: 'face'}, evidence.cases[1]],
    }),
  },
  {
    error: 'three model',
    name: 'missing model identities',
    transform: (evidence) => ({...evidence, current: {...evidence.current, files: []}}),
  },
  {
    error: 'strictly equal',
    name: 'a saved identity that differs from the candidate file hash',
    transform: (evidence) => ({...evidence, identity: {nativeSha256: 'different saved file'}}),
  },
  {
    error: 'Workers',
    name: 'inactive Workers',
    transform: (evidence) => ({
      ...evidence,
      current: {
        ...evidence.current,
        buffering: [{status: 'idle'}, {status: 'active'}, {status: 'active'}],
      },
    }),
  },
  {
    error: 'capture poses',
    name: 'a mismatched parity pose count',
    transform: (evidence) => ({...evidence, parity: {...evidence.parity, poses: 1}}),
  },
  {
    error: 'exact pixels',
    name: 'different applied parameter values',
    transform: (evidence) => ({
      ...evidence,
      parity: {
        ...evidence.parity,
        rows: evidence.parity.rows.map((row) => ({...row, actualEqual: false})),
      },
    }),
  },
  {
    error: 'exact pixels',
    name: 'different rendered pixels',
    transform: (evidence) => ({
      ...evidence,
      parity: {
        ...evidence.parity,
        rows: evidence.parity.rows.map((row) => ({...row, maximumChannelDelta: 1})),
      },
    }),
  },
  {
    error: 'same model',
    name: 'playback from a different model',
    transform: (evidence) => ({
      ...evidence,
      playback: {
        ...evidence.playback,
        files: evidence.playback.files.map((file) => ({...file, sha256: 'different playback'})),
      },
    }),
  },
  {
    error: 'animate',
    name: 'unchanged rendered playback pixels',
    transform: (evidence) => ({
      ...evidence,
      playback: {
        ...evidence.playback,
        samples: evidence.playback.samples.map((sample) => ({...sample, hash: 1})),
      },
    }),
  },
  {
    error: 'must move',
    name: 'motionless clothing physics',
    transform: (evidence) => ({
      ...evidence,
      playback: {
        ...evidence.playback,
        samples: evidence.playback.samples.map(
          (sample): PlaybackSample => ({...sample, actual: [{}, {}, {'cloth-test': 0}]}),
        ),
      },
    }),
  },
  {
    error: 'must return',
    name: 'clothing that does not return after input stops',
    transform: (evidence) => ({
      ...evidence,
      playback: {
        ...evidence.playback,
        samples: evidence.playback.samples.map(
          (sample): PlaybackSample => ({...sample, actual: [{}, {}, {'cloth-test': 1}]}),
        ),
      },
    }),
  },
  {
    error: 'samples',
    name: 'missing playback samples',
    transform: (evidence) => ({...evidence, playback: {...evidence.playback, samples: []}}),
  },
]

it.each(rejected)('should reject $name', ({error, transform}) => {
  expect(() => evaluateEvidence(transform(createEvidence()))).toThrow(error)
})
