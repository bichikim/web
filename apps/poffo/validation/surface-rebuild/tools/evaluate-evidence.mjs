// @ts-check
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'

/** @param {import('./types').FrameMetrics} result */
const fps = (result) => {
  const MILLISECONDS = 1000
  return result.presented.map((frames) => (frames.length * MILLISECONDS) / result.duration)
}
/** @param {import('./types').PlaybackSample} sample */
const magnitude = (sample) =>
  Math.hypot(
    ...Object.entries(sample.actual[2])
      .filter(([id]) => id.startsWith('cloth-'))
      .map(([, value]) => value),
  )

/**
 * Returns the report or throws when evidence fails the existing model, pose or playback rules.
 * Does not read files, mutate evidence or write a success record.
 * @param {import('./types').VerificationEvidence} evidence
 * @returns {import('./types').VerificationReport}
 */
export function evaluateEvidence(evidence) {
  const {before, captures, cases, current, frames, identity, modelSha256, parity, playback} =
    evidence
  const {files} = current
  const MODEL_COUNT = 3
  assert.equal(files.length, MODEL_COUNT, 'All three model identities must be recorded')
  assert.equal(files[2].sha256, modelSha256, 'Benchmark model must match the verified candidate')
  assert.deepEqual(captures, files, 'Static capture models must match the benchmark models')
  assert.equal(current.buffering.length, files.length, 'Worker evidence must cover every model')
  assert.equal(frames.length, cases.length, 'All requested pose captures must be present')
  assert(
    frames.every((frame, index) =>
      isDeepStrictEqual(
        {values: frame.values, view: frame.view},
        {values: cases[index].values, view: cases[index].view},
      ),
    ),
    'Recorded poses must match the requested pose plan',
  )
  assert.deepEqual(
    parity.rows.map((row) => row.path),
    frames.map((frame) => frame.path),
    'Parity evidence must cover the same pose captures',
  )
  const lastSample = playback.samples.at(-1)
  assert(lastSample !== undefined, 'Playback samples must be present')
  const report = {
    allWorkers: current.buffering.every((item) => item.status === 'active'),
    baselineFps: fps(before),
    compositedFps: fps(current),
    exactPoses: parity.rows.every((row) => row.actualEqual && row.maximumChannelDelta === 0),
    modelSha256,
    playback: {
      distinctPixels: new Set(
        playback.samples.flatMap((sample) => (sample.hash === undefined ? [] : [sample.hash])),
      ).size,
      duration: lastSample.elapsed,
      lastCloth: magnitude(lastSample),
      peakCloth: Math.max(...playback.samples.map(magnitude)),
      samples: playback.samples.length,
    },
    poses: parity.poses,
  }
  assert.equal(modelSha256, identity.nativeSha256)
  assert(report.allWorkers, 'Actual Workers must remain active')
  assert.equal(parity.poses, cases.length, 'All requested capture poses must be present')
  assert.equal(parity.rows.length, cases.length, 'All capture rows must be present')
  assert(report.exactPoses, 'Static poses must retain exact pixels and parameter values')
  assert.deepEqual(playback.files, files, 'Playback and benchmark must use the same model files')
  assert(report.playback.distinctPixels > 1, 'Rendered pixels must animate')
  assert(report.playback.peakCloth > 0, 'Clothing physics must move')
  assert(
    report.playback.lastCloth < report.playback.peakCloth,
    'Clothing must return after input stops',
  )
  return report
}
