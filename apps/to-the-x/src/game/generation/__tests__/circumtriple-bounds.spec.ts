/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {circumtripleBounds} from '../circumtriple-bounds'
import {binaryStar} from './binary-star'
const star = {
  ...binaryStar,
  companions: [
    {...binaryStar.companions![0], eccentricity: 0.1, orbit: 0.1},
    {...binaryStar.companions![0], eccentricity: 0.1, id: 'star:binary:2', mass: 0.4, orbit: 1},
  ],
}
describe('circumtripleBounds', () => {
  it('should combine all stellar masses and light outside both nested stellar orbits', () => {
    const bounds = circumtripleBounds(star)!
    expect(bounds.mass).toBeCloseTo(2.2)
    expect(bounds.luminosity).toBe(2)
    expect(bounds.inner).toBeGreaterThan(star.companions[1].orbit)
    expect(
      circumtripleBounds({
        ...star,
        companions: [star.companions[0], {...star.companions[1], eccentricity: 0.5}],
      })!.inner,
    ).toBeGreaterThan(bounds.inner)
  })
  it.each([0.15, 0.3])(
    'should reject a stellar hierarchy whose outer orbit is too close: %s AU',
    (orbit) => {
      expect(
        circumtripleBounds({
          ...star,
          companions: [star.companions[0], {...star.companions[1], orbit}],
        }),
      ).toBeNull()
    },
  )
  it('should reject an incomplete or higher-order hierarchy', () => {
    expect(circumtripleBounds(binaryStar)).toBeNull()
    expect(
      circumtripleBounds({...star, companions: [...star.companions, star.companions[1]]}),
    ).toBeNull()
  })
})
