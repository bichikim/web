import {describe, expect, it} from 'vitest'
import {createRandom} from '../random'
import {sampleSersic} from '../sersic'

describe('sampleSersic', () => {
  it.each([1, 2, 3, 4] as const)(
    'should enclose half the sampled projected population at the effective radius for n=%i',
    (index) => {
      const random = createRandom(731, `sersic:${index}`)
      const radii = Array.from({length: 10000}, () => sampleSersic(random, index, 0.1))
      const fraction = radii.filter((radius) => radius <= 0.1).length / radii.length
      expect(Math.abs(fraction - 0.5)).toBeLessThan(0.02)
      const outer = radii.filter((radius) => radius <= 0.4).length / radii.length
      if (index === 1) {
        expect(Math.abs(outer - 0.991)).toBeLessThan(0.01)
      }
      if (index === 4) {
        expect(Math.abs(outer - 0.847)).toBeLessThan(0.02)
      }
    },
  )
})
