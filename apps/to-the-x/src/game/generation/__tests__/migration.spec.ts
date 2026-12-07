import {describe, expect, it} from 'vitest'
import {migrateGiantOrbit, migrateOrbit} from '../migration'
import {createDisk} from '../protoplanetary-disk'
import type {Star} from '../../types'
const star: Star = {
  age: 4,
  companions: [],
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
const disk = createDisk(42, star)
const planet = {core: 1, gas: 0, orbit: 0.1}

describe('migrateOrbit', () => {
  it('should move a low-mass inner planet inward while respecting the stellar corotation trap', () => {
    const migrated = migrateOrbit(planet, disk, 2, 3)
    const trap = (star.mass * (3 / 365.25) ** 2) ** (1 / 3)
    expect(migrated).toBeLessThan(planet.orbit)
    expect(migrated).toBeGreaterThanOrEqual(trap)
  })
  it('should not migrate without gas, without remaining formation time or outside the rocky zone', () => {
    expect(migrateOrbit(planet, {...disk, gas: 0}, 2, 3)).toBe(planet.orbit)
    expect(migrateOrbit(planet, disk, 0, 3)).toBe(planet.orbit)
    expect(migrateOrbit({...planet, orbit: 10}, disk, 2, 3)).toBe(10)
    expect(migrateOrbit({...planet, gas: 10}, disk, 2, 3)).toBe(planet.orbit)
  })
  it('should stop outside the Roche boundary even for an extremely rapid stellar spin', () => {
    const migrated = migrateOrbit(planet, disk, 2, 0.01)
    const roche = 2.44 * 0.000042635 * ((star.mass * 332946) / planet.core) ** (1 / 3)
    expect(migrated).toBeGreaterThanOrEqual(roche)
    expect(Number.isFinite(migrated)).toBe(true)
  })
})

describe('migrateGiantOrbit', () => {
  const giant = {core: 20, gas: 280, orbit: 3}
  it('should integrate torque over the current age window instead of a future interval', () => {
    const early = migrateGiantOrbit(giant, disk, {duration: 0.2, elapsedMyr: 0.3}, 3)
    const late = migrateGiantOrbit(giant, disk, {duration: 0.2, elapsedMyr: 2}, 3)
    expect(early).toBeLessThan(late)
    expect(migrateGiantOrbit(giant, disk, {duration: 0.2, elapsedMyr: 0}, 3)).toBe(giant.orbit)
  })
  it('should move giants inward with remaining disk time while deeper gaps slow heavier planets', () => {
    const moved = migrateGiantOrbit(giant, disk, {duration: 2}, 3)
    const massive = migrateGiantOrbit({...giant, gas: 2980}, disk, {duration: 2}, 3)
    expect(moved).toBeLessThan(giant.orbit)
    expect(massive).toBeGreaterThan(moved)
    expect(massive).toBeLessThan(giant.orbit)
    expect(moved).toBeGreaterThanOrEqual(disk.inner)
  })
  it('should preserve an orbit without gas, remaining time or a gas-dominated planet', () => {
    expect(migrateGiantOrbit(giant, {...disk, gas: 0}, {duration: 2}, 3)).toBe(giant.orbit)
    expect(migrateGiantOrbit(giant, disk, {duration: 0}, 3)).toBe(giant.orbit)
    expect(migrateGiantOrbit(giant, {...disk, gasLifetime: 0}, {duration: 2}, 3)).toBe(giant.orbit)
    expect(migrateGiantOrbit({...giant, gas: 0}, disk, {duration: 2}, 3)).toBe(giant.orbit)
  })
})
