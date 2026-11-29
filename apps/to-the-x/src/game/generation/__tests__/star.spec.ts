/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateStar} from '../star'
import {createRandom} from '../random'
describe('generateStar', () => {
  it('should retain a broad low-mass spectrum inside the M-dwarf class', () => {
    const dwarfs = Array.from({length: 4096}, (_, seed) =>
      generateStar(`s-${seed}`, createRandom(seed, 'masses')),
    ).filter((star) => star.kind === 'main-sequence' && star.spectral === 'M')
    const fraction = dwarfs.filter((star) => star.mass > 0.3).length / dwarfs.length
    expect(fraction).toBeGreaterThan(0.18)
    expect(fraction).toBeLessThan(0.32)
  })
  it('should reproduce the local living-star component mix after adding companions', () => {
    const stars = Array.from({length: 8192}, (_, seed) =>
      generateStar(`s-${seed}`, createRandom(seed, 'census')),
    )
    const components = stars
      .flatMap((star) => [star, ...(star.companions ?? [])])
      .filter((body) => body.kind !== 'black-hole')
    for (const [spectral, expected] of [
      ['M', 0.7924],
      ['K', 0.1232],
      ['G', 0.0532],
      ['F', 0.0196],
      ['A', 0.0112],
    ] as const) {
      const fraction =
        components.filter((body) => body.spectral === spectral).length / components.length
      expect(Math.abs(fraction - expected)).toBeLessThan(0.015)
    }
    expect(stars.every((star) => star.age < star.lifetime)).toBe(true)
  })
  it('should produce low-mass-dominated stars, multiples and rare dark stellar remnants', () => {
    const stars = Array.from({length: 4096}, (_, seed) =>
      generateStar(`s-${seed}`, createRandom(seed, 'stellar')),
    )
    expect(stars.filter((star) => star.mass < 0.5).length).toBeGreaterThan(stars.length / 2)
    expect(stars.some((star) => star.companions?.length === 1)).toBe(true)
    expect(stars.some((star) => star.companions?.length === 2)).toBe(true)
    const holes = stars.filter((star) => star.kind === 'black-hole')
    expect(holes.length).toBeGreaterThan(0)
    expect(holes.length).toBeLessThan(stars.length / 50)
    for (const hole of holes) {
      expect(hole.luminosity).toBe(0)
      expect(hole.horizon).toBeCloseTo(2.953 * hole.mass, 5)
      expect(hole.diskMass).toBe(0)
    }
  })
})
