/** @vitest-environment node */
import {expect, expectTypeOf, it} from 'vitest'
import {parseEvidence} from '../parse-evidence.mjs'
import {evaluateEvidence} from '../evaluate-evidence.mjs'
import type {VerificationEvidence} from '../types'
import {createEvidence} from './fixtures'

it('should parse typed evidence while retaining metadata used by identity comparisons', () => {
  const source = createEvidence()
  const input = {
    ...source,
    captures: source.captures.map((file) => ({...file, producer: 'different capture pipeline'})),
  }
  const evidence = parseEvidence(input)
  expect(evidence).toEqual(input)
  expectTypeOf(evidence).toEqualTypeOf<VerificationEvidence>()
  expect(() => evaluateEvidence(evidence)).toThrow('models')
})

it.each([
  {frames: undefined},
  {current: {...createEvidence().current, duration: '12000'}},
  {cases: [{values: {'body-x': '10'}, view: 'sleeve'}]},
  {
    playback: {
      ...createEvidence().playback,
      samples: [{actual: [{}, {}, {'cloth-test': '1'}], elapsed: 1}],
    },
  },
])('should reject malformed file evidence %#', (invalid) => {
  expect(() => parseEvidence({...createEvidence(), ...invalid})).toThrow()
})
