/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import type {PlanetFormation, Star} from '../../types'
import {createRandom} from '../random'
import {generateResources, RESOURCE_BALANCE} from '../resources'

const star: Star = {
  age: 4.6,
  diskMass: 3300,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G',
  system: 's-0',
  temperature: 5772,
}
const rocky: PlanetFormation = {
  eccentricity: 0.02,
  kind: 'rocky',
  mass: 1,
  orbit: 1,
  period: 1,
  radius: 1,
  temperature: 255,
}
const generate = (formation = rocky, seed = 42) =>
  generateResources({
    formation,
    habitat: 0.9,
    random: createRandom(seed, 'resources'),
    star,
  })

describe('generateResources', () => {
  it('should increase the maintenance threshold in a less suitable environment', () => {
    const favorable = generateResources({formation: rocky, habitat: 0.9, random: () => 0.5, star})
    const harsh = generateResources({formation: rocky, habitat: 0.45, random: () => 0.5, star})
    expect(harsh.naturalFood.capacity).toBeLessThan(favorable.naturalFood.capacity)
    expect(harsh.naturalFood.minimum).toBeGreaterThan(favorable.naturalFood.minimum)
  })
  it('should reproduce accessible reserves with independent resource variation', () => {
    expect(generate()).toEqual(generate())
    expect(generate(rocky, 43).deposits).not.toEqual(generate().deposits)
    expect(Object.values(generate().deposits).every(Number.isFinite)).toBe(true)
  })
  it('should favor rocky ores and outer volatile reservoirs without exposing giant cores', () => {
    const inner = generate()
    const icy = generate({...rocky, kind: 'icy', orbit: 4, temperature: 128})
    const giant = generate({
      ...rocky,
      kind: 'gas-giant',
      mass: 318,
      orbit: 5.2,
      radius: 11.2,
      temperature: 112,
    })
    expect(inner.deposits.metal).toBeGreaterThan(icy.deposits.metal)
    expect(icy.deposits['energy-source']).toBeGreaterThan(inner.deposits['energy-source'])
    expect(giant.deposits.metal).toBe(0)
    expect(giant.deposits.food).toBe(0)
    expect(giant.deposits['energy-source']).toBeGreaterThan(icy.deposits['energy-source'])
  })
  it('should keep suitable but lifeless planets and bound renewable stocks by their own capacity', () => {
    const worlds = Array.from({length: 32}, (_, seed) => generate(rocky, seed))
    expect(worlds.some((world) => world.deposits.food === 0)).toBe(true)
    expect(worlds.some((world) => world.deposits.food > 0)).toBe(true)
    for (const world of worlds) {
      expect(world.deposits.food).toBe(world.naturalFood.capacity)
      expect(world.naturalFood.minimum).toBeLessThanOrEqual(world.naturalFood.capacity)
      expect(world.regeneration).toBeGreaterThanOrEqual(0)
    }
  })
  it('should permit large gameplay multipliers without changing physical inputs or mixing resource scales', () => {
    const normal = generate()
    const rich = generateResources({
      balance: {...RESOURCE_BALANCE, scale: {...RESOURCE_BALANCE.scale, metal: 100}},
      formation: rocky,
      habitat: 0.9,
      random: createRandom(42, 'resources'),
      star,
    })
    expect(rich.deposits.metal / normal.deposits.metal).toBeCloseTo(100, 0)
    expect(rich.deposits['energy-source']).toBe(normal.deposits['energy-source'])
    expect(rich.naturalFood).toEqual(normal.naturalFood)
    expect(rocky.mass).toBe(1)
  })
})
