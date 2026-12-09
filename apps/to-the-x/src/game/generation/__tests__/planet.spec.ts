import {describe, expect, it} from 'vitest'
import {generatePlanet} from '../planet'
import {habitatCeiling, habitatEnvironment} from '../habitat'
import type {Star} from '../../types'
const star: Star = {
  age: 4,
  diskMass: 6000,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G',
  system: 'sample',
  temperature: 5772,
}
const seed = {core: 1, gas: 0, id: 'world', name: '행성', orbit: 0.04}
const generate = (orbit: number, luminosity = 1) =>
  generatePlanet(
    {...seed, orbit},
    {...star, luminosity, snowLine: 2.7 * Math.sqrt(luminosity)},
    () => 0.5,
    () => 0.5,
  )

describe('generatePlanet', () => {
  it('should keep 90 percent worlds behind each of the three environmental conditions', () => {
    const good = {atmosphere: 1, stellarCalm: 1, surfaceWater: 1}
    expect(habitatCeiling(good)).toBeGreaterThanOrEqual(0.9)
    for (const condition of ['atmosphere', 'stellarCalm', 'surfaceWater'] as const) {
      const ceiling = habitatCeiling({...good, [condition]: 0.5})
      expect(ceiling).toBeGreaterThanOrEqual(0.7)
      expect(ceiling).toBeLessThan(0.9)
    }
  })
  it('should penalize a young active host beyond the effect of its visible light', () => {
    const body = generate(1).formation!
    const environment = (age: number) =>
      habitatEnvironment({
        body,
        random: () => 0.99,
        star: {...star, age, spectral: 'M'},
        stellarTemperature: 255,
      })
    expect(habitatCeiling(environment(0.2))).toBeLessThan(0.9)
    expect(habitatCeiling(environment(12))).toBeGreaterThanOrEqual(0.9)
  })
  it('should classify an irradiated rocky surface as lava without making it a random planet kind', () => {
    const planet = generate(0.04)
    expect(planet.formation).toMatchObject({kind: 'rocky', surface: 'lava'})
    expect(planet.formation!.substellarTemperature).toBeGreaterThanOrEqual(1500)
    expect(planet.deposits.food).toBe(0)
    expect(planet.deposits.metal).toBeGreaterThan(0)
    expect(generate(0.04)).toEqual(planet)
  })
  it('should use luminosity and distance rather than distance alone', () => {
    expect(generate(0.04, 0.01).formation!.surface).toBeUndefined()
    expect(generate(0.4, 100).formation!.surface).toBe('lava')
    expect(generate(1).formation!.surface).toBeUndefined()
    expect(generate(1).formation!.temperature).toBe(255)
  })
  it('should apply the melting threshold exactly and never call a hot gas envelope lava', () => {
    const boundary = ((255 * Math.SQRT2) / 1500) ** 2
    expect(generate(boundary * 1.001).formation!.surface).toBeUndefined()
    expect(generate(boundary * 0.999).formation!.surface).toBe('lava')
    const giant = generatePlanet(
      {...seed, gas: 10},
      star,
      () => 0.5,
      () => 0.5,
    )
    expect(giant.formation!.kind).toBe('gas-giant')
    expect(giant.formation!.surface).toBeUndefined()
  })
})
