/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createDisk, diskSolids, solidDensity} from '../protoplanetary-disk'
import {generateStar} from '../star'
import {createRandom} from '../random'

const solar = {
  ...generateStar('test', createRandom(42, 'star')),
  diskMass: 6000,
  luminosity: 1,
  mass: 1,
  snowLine: 2.7,
}
const dwarfSamples = [731, 2026].map((seed) => {
  const stars = []
  for (let index = 0; index < 10000 && stars.length < 512; index += 1) {
    const id = `s-${index.toString(36)}`
    const star = generateStar(id, createRandom(seed, id))
    if (star.mass >= 0.35 && star.mass < 0.6 && star.companions?.length === 0) {
      stars.push(star)
    }
  }
  return {seed, stars}
})
describe('protoplanetary disk', () => {
  it.each(dwarfSamples)(
    'should keep disk radius independent of stellar selection for seed $seed',
    ({seed, stars}) => {
      expect(stars).toHaveLength(512)
      const mean =
        stars.reduce(
          (sum, star) =>
            sum + Math.log10(createDisk(seed, star).radius / (30 * Math.sqrt(star.mass))),
          0,
        ) / stars.length
      expect(Math.abs(mean)).toBeLessThan(0.06)
    },
  )
  it('should conserve its solid budget when a radial interval is split across the snow line', () => {
    const disk = createDisk(42, solar)
    const entire = diskSolids(disk, disk.inner, disk.outer)
    expect(entire).toBeCloseTo(disk.solids, 8)
    expect(
      diskSolids(disk, disk.inner, solar.snowLine) + diskSolids(disk, solar.snowLine, disk.outer),
    ).toBeCloseTo(entire, 8)
    expect(diskSolids(disk, 10000, 20000)).toBe(0)
    expect(solidDensity(disk, solar.snowLine * 1.001)).toBeGreaterThan(
      solidDensity(disk, solar.snowLine * 0.999),
    )
  })
  it('should move the sublimation edge outward with luminosity and scale solids with available matter', () => {
    const dim = createDisk(42, solar)
    const luminous = createDisk(42, {...solar, luminosity: 16})
    const poor = createDisk(42, {...solar, diskMass: solar.diskMass / 100})
    expect(luminous.inner).toBeGreaterThan(dim.inner)
    expect(poor.solids).toBeCloseTo(dim.solids / 100, 8)
    expect(createDisk(42, solar)).toEqual(dim)
  })
})
