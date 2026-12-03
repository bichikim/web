import {describe, expect, it} from 'vitest'
import {generateSatellites} from '../satellites'
import {generatePlanet} from '../planet'
import {createDisk} from '../protoplanetary-disk'
import type {Star} from '../../types'

const star: Star = {
  age: 4.5,
  companions: [],
  diskMass: 10000,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G',
  system: 'sample',
  temperature: 5772,
}
const giant = generatePlanet(
  {core: 80, gas: 3100, id: 'giant', name: '행성', orbit: 5.2},
  star,
  () => 0.5,
  () => 0.5,
)
const disk = createDisk(42, star)
const remainingSolids = disk.solids - giant.formation!.coreMass!

describe('generateSatellites', () => {
  it('should spend only the explicit unspent budget after parent formation', () => {
    const moons = generateSatellites(42, star, [giant], 0.1)
    expect(moons.length).toBeGreaterThan(0)
    expect(moons.reduce((sum, moon) => sum + moon.formation!.coreMass!, 0)).toBeLessThanOrEqual(0.1)
    expect(generateSatellites(42, star, [giant], 0)).toEqual([])
  })
  it('should generate reproducible major moons from a giant planet and a finite remaining solid budget', () => {
    const moons = generateSatellites(42, star, [giant], remainingSolids)
    expect(moons.length).toBeGreaterThan(1)
    expect(moons).toEqual(generateSatellites(42, star, [giant], remainingSolids))
    expect(new Set(moons.map((moon) => moon.id)).size).toBe(moons.length)
    expect(
      moons.reduce((sum, moon) => sum + moon.formation!.mass, 0) + giant.formation!.coreMass!,
    ).toBeLessThanOrEqual(disk.solids)
    expect(generateSatellites(42, star, [giant], 0)).toEqual([])
  })
  it('should generate only planet-sized satellites rather than numerous small moons', () => {
    const moons = Array.from({length: 24}, (_, seed) =>
      generateSatellites(seed, star, [giant], remainingSolids),
    ).flat()
    expect(moons.length).toBeGreaterThan(0)
    expect(moons.every((moon) => moon.formation!.radius * 6371 * 2 >= 4000)).toBe(true)
  })
  it('should keep every moon outside its Roche boundary and inside the stable Hill region', () => {
    const moons = generateSatellites(42, star, [giant], remainingSolids)
    for (const moon of moons) {
      const orbit = moon.satellite!
      const roche =
        2.44 *
        moon.formation!.radius *
        0.000042635 *
        (giant.formation!.mass / moon.formation!.mass) ** (1 / 3)
      const hill =
        giant.formation!.orbit * (giant.formation!.mass / (3 * star.mass * 332946)) ** (1 / 3)
      expect(orbit.parent).toBe(giant.id)
      expect(orbit.orbit).toBeGreaterThan(roche)
      expect(orbit.orbit).toBeLessThan(hill * 0.4895)
      expect(orbit.period ** 2).toBeCloseTo(orbit.orbit ** 3 / (giant.formation!.mass / 332946), 10)
      expect(moon.formation!.orbit).toBe(giant.formation!.orbit)
      expect(moon.deposits.metal).toBeGreaterThan(0)
    }
  })
  it('should reject systems with no room for a surviving moon rather than force a count', () => {
    const close = generatePlanet(
      {core: 1, gas: 0, id: 'close', name: '행성', orbit: 0.01},
      star,
      () => 0.5,
      () => 0.5,
    )
    expect(generateSatellites(42, star, [close], disk.solids - close.formation!.coreMass!)).toEqual(
      [],
    )
  })
  it('should allow impact-origin moons of rocky planets without changing their parent', () => {
    const parent = generatePlanet(
      {core: 10, gas: 0, id: 'rock', name: '행성', orbit: 1},
      star,
      () => 0.5,
      () => 0.5,
    )
    const original = structuredClone(parent)
    const moons = Array.from({length: 32}, (_, seed) =>
      generateSatellites(seed, star, [parent], disk.solids - parent.formation!.coreMass!),
    ).flat()
    expect(moons.length).toBeGreaterThan(0)
    expect(moons.every((moon) => moon.satellite?.origin === 'impact')).toBe(true)
    expect(parent).toEqual(original)
  })
})
