/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import type {Star} from '../../types'
import {generatePlanetaryDisk} from '../../generation/planetary-disk'
import {createDisk} from '../../generation/protoplanetary-disk'
import {createRandom} from '../../generation/random'
import {generateStar} from '../../generation/star'
const SAMPLE_SEED = 42
const sample: Star[] = []
for (let index = 0; index < 65536 && sample.length < 512; index += 1) {
  const id = `s-${index.toString(36)}`
  const star = generateStar(id, createRandom(SAMPLE_SEED, id))
  if (star.mass >= 0.7 && star.mass <= 1.3 && star.companions?.length === 0) {
    sample.push(star)
  }
}
const DWARF_SEED = 123456789
const dwarfs: Star[] = []
for (let index = 0; index < 65536 && dwarfs.length < 2048; index += 1) {
  const id = `s-${index.toString(36)}`
  const star = generateStar(id, createRandom(DWARF_SEED, id))
  if (star.mass >= 0.35 && star.mass < 0.6 && star.companions?.length === 0) {
    dwarfs.push(star)
  }
}
const WIDE_SEED = 8731
const massive: Star[] = []
for (let index = 0; index < 65536 && massive.length < 256; index += 1) {
  const id = `s-${index.toString(36)}`
  const star = generateStar(id, createRandom(WIDE_SEED, id))
  if (star.mass >= 1.5 && star.mass <= 5 && star.companions?.length === 0) {
    massive.push(star)
  }
}
const projected = (mass: number, minimum = 30, maximum = 6000) =>
  mass <= minimum
    ? 0
    : Math.sqrt(1 - (minimum / mass) ** 2) -
      (mass > maximum ? Math.sqrt(1 - (maximum / mass) ** 2) : 0)
describe('giant population across stellar and disk formation', () => {
  it('should form intermediate-period M-dwarf giants through orbital migration', () => {
    const planets = dwarfs.flatMap(
      (star) => generatePlanetaryDisk(DWARF_SEED, star, createDisk(DWARF_SEED, star)).planets,
    )
    const occurrence =
      planets
        .filter((planet) => {
          const days = planet.formation!.period * 365.25
          return days >= 100 && days < 1000
        })
        .reduce((sum, planet) => sum + projected(planet.formation!.mass, 100, 3162), 0) /
      dwarfs.length
    expect(occurrence).toBeGreaterThanOrEqual(0.005)
    expect(occurrence).toBeLessThanOrEqual(0.06)
    expect(
      planets.some(
        (planet) =>
          planet.formation!.kind === 'gas-giant' &&
          planet.formation!.orbit < planet.formation!.initialOrbit!,
      ),
    ).toBe(true)
  })
  it('should retain a spread of wide-orbit massive giants below the former envelope ceiling', () => {
    const planets = massive.flatMap(
      (star) => generatePlanetaryDisk(WIDE_SEED, star, createDisk(WIDE_SEED, star)).planets,
    )
    const giants = planets.filter((planet) => {
      const {mass, orbit} = planet.formation!
      return mass >= 5 * 318 && mass <= 13 * 318 && orbit >= 10 && orbit < 100
    })
    expect(massive).toHaveLength(256)
    expect(giants.length / massive.length).toBeGreaterThanOrEqual(0.02)
    expect(giants.length / massive.length).toBeLessThanOrEqual(0.25)
    expect(
      new Set(giants.map((planet) => Math.round(planet.formation!.mass))).size,
    ).toBeGreaterThan(3)
  })
  it('should keep long-period giant occurrence around massive M dwarfs within the observational interval', () => {
    const planets = dwarfs.flatMap(
      (star) => generatePlanetaryDisk(DWARF_SEED, star, createDisk(DWARF_SEED, star)).planets,
    )
    const occurrence =
      planets
        .filter((planet) => {
          const days = planet.formation!.period * 365.25
          return days >= 1000 && days < 10000
        })
        .reduce((sum, planet) => sum + projected(planet.formation!.mass, 100, 3162), 0) /
      dwarfs.length
    expect(dwarfs).toHaveLength(2048)
    const resolution = 1 / dwarfs.length
    expect(occurrence).toBeGreaterThanOrEqual(0.04 - resolution)
    expect(occurrence).toBeLessThanOrEqual(0.09 + resolution)
  })
  it('should reproduce broad RV occurrence intervals in both cold-giant orbital bins', () => {
    const planets = sample.flatMap(
      (star) => generatePlanetaryDisk(SAMPLE_SEED, star, createDisk(SAMPLE_SEED, star)).planets,
    )
    const occurrence = (inner: number, outer: number) =>
      planets
        .filter((planet) => planet.formation!.orbit >= inner && planet.formation!.orbit < outer)
        .reduce((sum, planet) => sum + projected(planet.formation!.mass), 0) / sample.length
    expect(sample).toHaveLength(512)
    expect(occurrence(2, 8)).toBeGreaterThan(0.08)
    expect(occurrence(2, 8)).toBeLessThan(0.2)
    expect(occurrence(8, 32)).toBeGreaterThan(0.04)
    expect(occurrence(8, 32)).toBeLessThan(0.16)
  })
})
