/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateSystem} from '../universe'
import {generateAsteroidBelts} from '../asteroid-belts'
import {createDisk, DISK_MODEL} from '../protoplanetary-disk'
import {layoutPlanets} from '../layout'
import {generatePlanet} from '../planet'
import {generatePlanetaryDisk} from '../planetary-disk'
const solar = {
  age: 1,
  companions: [],
  diskMass: 6000,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G' as const,
  system: 'sample',
  temperature: 5772,
}

// Fixed planetary clearing isolates debris erosion from the independently calibrated planet population.
const solarPlanets = [
  {core: 0.055, gas: 0, orbit: 0.39},
  {core: 0.815, gas: 0, orbit: 0.72},
  {core: 1, gas: 0, orbit: 1},
  {core: 0.107, gas: 0, orbit: 1.52},
  {core: 15, gas: 303, orbit: 5.2},
  {core: 15, gas: 80, orbit: 9.58},
  {core: 12, gas: 2, orbit: 19.2},
  {core: 14, gas: 3, orbit: 30},
].map((body, index) =>
  generatePlanet(
    {...body, id: `solar-${index}`, name: `planet-${index}`},
    solar,
    () => 0,
    () => 0.5,
  ),
)

describe('generateAsteroidBelts', () => {
  it('should allow no belts in a matter-poor disk and multiple belts when separated reservoirs remain', () => {
    expect(
      generateAsteroidBelts(
        42,
        {...solar, diskMass: 1e-10},
        [],
        createDisk(42, {...solar, diskMass: 1e-10}).solids,
      ),
    ).toEqual([])
    const counts = Array.from({length: 96}, (_, seed) => {
      const system = generateSystem(seed, 'sample')
      return system.planets.filter((planet) => planet.belt !== undefined).length
    })
    expect(counts).toContain(0)
    expect(Math.max(...counts)).toBeGreaterThan(2)
  })
  it('should conserve the material budget and reproduce the same reservoirs without moving planets', () => {
    const system = generateSystem(42, 'sample', solar)
    const planets = system.planets.filter((planet) => planet.belt === undefined)
    const formed = generatePlanetaryDisk(42, solar, createDisk(42, solar))
    const moonSolids = planets
      .filter((planet) => planet.satellite !== undefined)
      .reduce((sum, planet) => sum + planet.formation!.coreMass!, 0)
    const remainingSolids = formed.remainingSolids - moonSolids
    const belts = generateAsteroidBelts(42, solar, planets, remainingSolids)
    expect(belts).toEqual(generateAsteroidBelts(42, solar, planets, remainingSolids))
    const mass = belts.reduce((sum, belt) => sum + belt.belt!.mass!, 0)
    const cores = planets.reduce((sum, planet) => sum + planet.formation!.coreMass!, 0)
    expect(mass + cores).toBeLessThanOrEqual(createDisk(42, solar).solids)
    for (const belt of belts) {
      expect(belt.belt!.outer).toBeGreaterThan(belt.belt!.inner)
      expect(belt.deposits.metal).toBeGreaterThan(0)
      expect(belt.deposits.food).toBe(0)
      expect(belt).toMatchObject({
        colony: false,
        formation: null,
        maxSpace: 0,
        population: 0,
        regeneration: 0,
        space: 0,
        surveyed: false,
      })
      for (const planet of planets) {
        const formation = planet.formation!
        expect(
          belt.belt!.outer < formation.orbit * (1 - formation.eccentricity) ||
            belt.belt!.inner > formation.orbit * (1 + formation.eccentricity),
        ).toBe(true)
      }
    }
    expect(layoutPlanets(system.planets).filter(({planet}) => planet.belt === undefined)).toEqual(
      layoutPlanets(planets),
    )
  })
  it('should erode a matching reservoir with age instead of rerolling a count', () => {
    const young = generateAsteroidBelts(42, {...solar, age: 0.01}, [], createDisk(42, solar).solids)
    const old = generateAsteroidBelts(42, {...solar, age: 10}, [], createDisk(42, solar).solids)
    expect(young.length).toBeGreaterThan(0)
    expect(old.reduce((sum, planet) => sum + planet.belt!.mass!, 0)).toBeLessThan(
      young.reduce((sum, planet) => sum + planet.belt!.mass!, 0),
    )
  })
  it('should not turn every depleted interplanetary gap into a separate mining reservoir', () => {
    const spent = solarPlanets.reduce((sum, planet) => sum + planet.formation!.coreMass!, 0)
    const depleted = {...solar, age: 5, diskMass: spent / (DISK_MODEL.solidFraction * 0.9999)}
    expect(spent / createDisk(42, depleted).solids).toBeGreaterThan(0.999)
    const counts = Array.from(
      {length: 256},
      (_, seed) =>
        generateAsteroidBelts(
          seed,
          depleted,
          solarPlanets,
          createDisk(seed, depleted).solids - spent,
        ).length,
    )
    expect(counts.reduce((sum, count) => sum + count, 0) / counts.length).toBeLessThan(2)
    expect(counts.filter((count) => count >= 5).length).toBeLessThan(counts.length / 20)
  })
})
