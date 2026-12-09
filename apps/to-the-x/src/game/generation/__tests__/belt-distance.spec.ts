/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {beltDistance} from '../belt-distance'
describe('beltDistance', () => {
  it('should keep physically separate debris bands distinct even without planets', () => {
    const radii = [0.1, 1, 10, 100].map((orbit) => beltDistance(orbit, [], 10, 224))
    expect(radii).toEqual([...radii].sort((a, b) => a - b))
    expect(new Set(radii).size).toBe(radii.length)
    expect(radii[0]).toBeGreaterThan(224)
  })
  it('should interpolate inside a planetary gap rather than placing every belt at its midpoint', () => {
    const bodies = [
      {distance: 224, orbit: 1, radius: 17},
      {distance: 1344, orbit: 4, radius: 17},
    ]
    const inner = beltDistance(1.2, bodies, 10, 224)
    const outer = beltDistance(3.8, bodies, 10, 224)
    expect(inner).toBeGreaterThan(224 + 17 + 4)
    expect(outer).toBeLessThan(1344 - 17 - 4)
    expect(inner).toBeLessThan(outer)
  })
})
