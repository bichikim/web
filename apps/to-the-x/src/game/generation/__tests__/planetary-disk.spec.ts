/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import type {Star} from '../../types'
import {generatePlanetaryDisk} from '../planetary-disk'
import {createDisk} from '../protoplanetary-disk'
import {createRandom} from '../random'
import {generateStar} from '../star'
import {stellarBody} from '../stellar-body'
import {generateSystemStar} from '../system-star'
const SAMPLE_SEED = 42
const sample: Star[] = []
for (let index = 0; index < 65536 && sample.length < 24; index += 1) {
  const id = `s-${index.toString(36)}`
  const star = generateStar(id, createRandom(SAMPLE_SEED, id))
  if (star.mass >= 0.7 && star.mass <= 1.3 && star.companions?.length === 0) {
    sample.push(star)
  }
}
describe('generatePlanetaryDisk', () => {
  it.each(['s-1x', 's-84', 's-bk'])(
    'should keep the whole eccentric shared orbit outside the stellar cavity: %s',
    (system) => {
      const star = generateSystemStar(731, system)
      const disk = createDisk(731, star)
      expect(disk.mass).toBeGreaterThan(star.mass)
      const {planets} = generatePlanetaryDisk(731, star, disk)
      expect(planets.length).toBeGreaterThan(0)
      for (const {formation} of planets) {
        expect(formation!.orbit * (1 - formation!.eccentricity)).toBeGreaterThanOrEqual(disk.inner)
        expect(formation!.orbit * (1 + formation!.eccentricity)).toBeLessThanOrEqual(disk.outer)
      }
    },
  )
  it('should stop every growth stage at the observed star age before disk dispersal', () => {
    const young: Star = {
      ...stellarBody(2, 0.0001),
      companions: [],
      diskMass: 2 * 0.08 * 332946,
      metallicity: 0,
      snowLine: 10.8,
      system: 'sample',
    }
    const disk = createDisk(42, young)
    expect(disk.gasLifetime).toBeGreaterThan(young.age * 1000)
    expect(generatePlanetaryDisk(42, young, disk)).toEqual(
      generatePlanetaryDisk(42, young, {...disk, gasLifetime: young.age * 1000}),
    )
  })
  it('should require real gas and sufficient solids rather than injecting giant planets', () => {
    const star = sample[0]
    const disk = createDisk(SAMPLE_SEED, star)
    const absent = generatePlanetaryDisk(SAMPLE_SEED, star, {...disk, gas: 0}).planets
    expect(absent.every((planet) => planet.formation!.mass === planet.formation!.coreMass)).toBe(
      true,
    )
    const depleted = generatePlanetaryDisk(SAMPLE_SEED, star, {...disk, solids: 1}).planets
    expect(depleted.some((planet) => planet.formation!.kind === 'gas-giant')).toBe(false)
  })
  it('should retain mass budgets, determinism and the inability to accrete after gas dispersal', () => {
    for (const star of sample.slice(0, 24)) {
      const disk = createDisk(SAMPLE_SEED, star)
      const formed = generatePlanetaryDisk(SAMPLE_SEED, star, disk)
      const {planets, remainingSolids} = formed
      expect(generatePlanetaryDisk(SAMPLE_SEED, star, disk)).toEqual(formed)
      expect(remainingSolids).toBeGreaterThanOrEqual(0)
      expect(new Set(planets.map((planet) => planet.id)).size).toBe(planets.length)
      for (let index = 1; index < planets.length; index += 1) {
        const inner = planets[index - 1].formation!
        const outer = planets[index].formation!
        const hill =
          (((inner.mass + outer.mass) / (3 * star.mass * 332946)) ** (1 / 3) *
            (inner.orbit + outer.orbit)) /
          2
        expect(
          outer.orbit * (1 - outer.eccentricity) - inner.orbit * (1 + inner.eccentricity),
        ).toBeGreaterThan(10 * hill)
      }
      const solids = planets.reduce((sum, planet) => sum + planet.formation!.coreMass!, 0)
      const gas = planets.reduce(
        (sum, planet) => sum + planet.formation!.mass - planet.formation!.coreMass!,
        0,
      )
      expect(solids + remainingSolids).toBeLessThanOrEqual(disk.solids + 1e-8)
      expect(gas).toBeLessThanOrEqual(disk.gas + 1e-8)
      expect(generatePlanetaryDisk(SAMPLE_SEED, star, {...disk, gasLifetime: 0}).planets).toEqual(
        [],
      )
    }
  })
})
