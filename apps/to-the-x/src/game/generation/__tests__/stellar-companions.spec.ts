import {describe, expect, it} from 'vitest'
import {stellarCompanions} from '../stellar-companions'
import {stellarBody} from '../stellar-body'
import {createRandom} from '../random'

describe('stellarCompanions', () => {
  it.each([
    {frequency: 0.26, kind: 'main-sequence' as const, mass: 0.3},
    {frequency: 0.44, kind: 'main-sequence' as const, mass: 1},
    {frequency: 0.07, kind: 'black-hole' as const, mass: 14},
  ])(
    'should match the conditional surviving multiplicity for $kind / $mass',
    ({mass, kind, frequency}) => {
      const primary = stellarBody(mass, 1, kind)
      const samples = Array.from({length: 2048}, (_, seed) =>
        stellarCompanions(
          primary,
          'sample',
          (index) => `body-${index}`,
          createRandom(seed, 'companions'),
        ),
      )
      const measured = samples.filter((bodies) => bodies.length > 0).length / samples.length
      expect(Math.abs(measured - frequency)).toBeLessThan(0.035)
      expect(samples.flat().every((body) => body.age < body.lifetime)).toBe(true)
    },
  )
})
