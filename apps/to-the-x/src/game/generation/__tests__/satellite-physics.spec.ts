import {describe, expect, it} from 'vitest'
import {satelliteLimits, tidalFlux} from '../satellite-physics'

describe('satellite physics', () => {
  it('should exclude the phase-dependent outer stability island', () => {
    const host = {
      eccentricity: 0.05403698697220534,
      mass: 3048.62,
      orbit: 0.4016541953868839,
      stellarMass: 2.416918905940946,
    }
    const moon = {eccentricity: 0.003, mass: 0.042, radius: 0.4}
    const hill = host.orbit * (host.mass / (3 * host.stellarMass * 332946)) ** (1 / 3)
    const bounds = satelliteLimits(host, moon)
    expect(bounds.outer / hill).toBeCloseTo(
      0.4031 * (1 - 1.123 * host.eccentricity - 0.1862 * moon.eccentricity),
      10,
    )
    expect(bounds.outer).toBeLessThan(0.4112 * hill)
  })
  it('should produce Io-scale tidal heat for a rocky moon on an eccentric orbit', () => {
    const flux = tidalFlux(318, 0.286, 421700 / 149597870.7, 0.0041)
    expect(flux).toBeCloseTo(0.4486, 3)
    expect(tidalFlux(318, 0.286, 421700 / 149597870.7, 0)).toBe(0)
  })
  it('should shrink the outer stable region with planetary eccentricity and expand it with orbital distance', () => {
    const circular = satelliteLimits(
      {eccentricity: 0, mass: 1, orbit: 1, stellarMass: 1},
      {eccentricity: 0.001, mass: 0.01, radius: 0.1},
    )
    const eccentric = satelliteLimits(
      {eccentricity: 0.4, mass: 1, orbit: 1, stellarMass: 1},
      {eccentricity: 0.001, mass: 0.01, radius: 0.1},
    )
    const distant = satelliteLimits(
      {eccentricity: 0, mass: 1, orbit: 2, stellarMass: 1},
      {eccentricity: 0.001, mass: 0.01, radius: 0.1},
    )
    expect(eccentric.outer).toBeLessThan(circular.outer)
    expect(distant.outer).toBeCloseTo(circular.outer * 2)
    expect(circular.inner).toBeGreaterThan(0)
  })
})
