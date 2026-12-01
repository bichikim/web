import {createHash} from 'node:crypto'
import type {VerificationEvidence} from '../types'

export const native = Buffer.from('unchanged model')

export function createEvidence(): VerificationEvidence {
  const modelSha256 = createHash('sha256').update(native).digest('hex')
  const files = [
    {label: 'source', sha256: 'source hash'},
    {label: 'previous', sha256: 'previous hash'},
    {label: 'candidate', sha256: modelSha256},
  ]
  const metric = {
    buffering: files.map(() => ({status: 'active'})),
    duration: 12000,
    files,
    presented: files.map(() => [{time: 1}, {time: 2}]),
  }
  return {
    before: metric,
    captures: files,
    cases: [
      {values: {}, view: 'face'},
      {values: {}, view: 'sleeve'},
    ],
    current: metric,
    frames: [
      {path: 'face.png', values: {}, view: 'face'},
      {path: 'sleeve.png', values: {}, view: 'sleeve'},
    ],
    identity: {nativeSha256: modelSha256},
    modelSha256,
    parity: {
      poses: 2,
      rows: ['face.png', 'sleeve.png'].map((path) => ({
        actualEqual: true,
        maximumChannelDelta: 0,
        path,
      })),
    },
    playback: {
      files,
      samples: [
        {actual: [{}, {}, {'cloth-test': 1}], elapsed: 1, hash: 1},
        {actual: [{}, {}, {'cloth-test': 0}], elapsed: 18000, hash: 2},
      ],
    },
  }
}
