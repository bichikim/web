/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {binaryStability} from '../binary-stability'
import type {Star} from '../../types'
const primary: Star = {
  age: 4,
  diskMass: 6000,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G',
  system: 'binary',
  temperature: 5772,
}
const companion = {
  age: 4,
  eccentricity: 0,
  id: 'star:binary:1',
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  name: '동반성',
  orbit: 0.1,
  spectral: 'G' as const,
  temperature: 5772,
}
describe('binaryStability', () => {
  it('should place a shared triple disk outside the outer stellar orbit using all three stars', () => {
    const star = {
      ...primary,
      companions: [
        {...companion, orbit: 0.05},
        {
          ...companion,
          eccentricity: 0.1,
          id: 'star:binary:2',
          lifetime: 8,
          luminosity: 0.5,
          mass: 0.5,
          orbit: 1,
        },
      ],
      planetaryOrbit: 'circumtriple' as const,
    }
    const bounds = binaryStability(star, {inner: 0.07, outer: 100})
    expect(bounds.mass).toBe(2.5)
    expect(bounds.luminosity).toBe(2.5)
    expect(bounds.lifetime).toBe(8)
    expect(bounds.inner).toBeGreaterThan(2)
    expect(bounds.outer).toBe(100)
    const eccentric = binaryStability(
      {...star, companions: [star.companions[0], {...star.companions[1], eccentricity: 0.5}]},
      {inner: 0.07, outer: 100},
    )
    expect(eccentric.inner).toBeGreaterThan(bounds.inner)
  })

  it('should exclude the unstable inner circumbinary region and use total gravity and light', () => {
    const bounds = binaryStability({...primary, companions: [companion]}, {inner: 0.07, outer: 100})
    expect(bounds.inner).toBeCloseTo(2.3875 * companion.orbit, 5)
    expect(bounds.mass).toBe(2)
    expect(bounds.luminosity).toBe(2)
  })
  it('should truncate a circumprimary disk for a wide binary and narrow it with eccentricity', () => {
    const circular = binaryStability(
      {...primary, companions: [{...companion, orbit: 1000}]},
      {inner: 0.07, outer: 300},
    )
    const eccentric = binaryStability(
      {...primary, companions: [{...companion, eccentricity: 0.5, orbit: 1000}]},
      {inner: 0.07, outer: 300},
    )
    expect(circular.outer).toBeCloseTo(274, 5)
    expect(eccentric.outer).toBeLessThan(circular.outer)
    expect(circular.mass).toBe(1)
  })
})
