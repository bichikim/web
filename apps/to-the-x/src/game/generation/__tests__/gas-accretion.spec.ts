/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {accreteGas} from '../gas-accretion'
import {createDisk} from '../protoplanetary-disk'
import type {Star} from '../../types'

const star: Star = {
  age: 0.5,
  companions: [],
  diskMass: 50000,
  lifetime: 2,
  luminosity: 16,
  mass: 2,
  metallicity: 0,
  snowLine: 10.8,
  spectral: 'A',
  system: 'sample',
  temperature: 8500,
}
const disk = createDisk(42, star)
const input = {available: 4000, core: 30, duration: 0.01, orbit: 40}

describe('accreteGas', () => {
  it('should require gas, a core, a valid disk location, time and an unspent budget', () => {
    expect(accreteGas({...disk, gas: 0}, input)).toBe(0)
    expect(accreteGas(disk, {...input, core: 0})).toBe(0)
    expect(accreteGas(disk, {...input, orbit: disk.outer * 2})).toBe(0)
    expect(accreteGas(disk, {...input, duration: 0})).toBe(0)
    expect(accreteGas(disk, {...input, available: 0})).toBe(0)
  })
  it('should grow with elapsed time while retaining a spread of masses below the budget', () => {
    const short = accreteGas(disk, input)
    const long = accreteGas(disk, {...input, duration: 0.1})
    expect(short).toBeGreaterThan(0)
    expect(long).toBeGreaterThan(short)
    expect(long).toBeLessThan(input.available)
    expect(accreteGas(disk, {...input, available: 20})).toBeLessThanOrEqual(20)
  })
  it('should retain cooling as a separate limit before runaway accretion', () => {
    const core = 8
    const duration = 0.01
    const cooling = 1 - (3 * duration * core ** 3) / 1000
    expect(accreteGas(disk, {...input, core, duration})).toBeCloseTo(
      core * (cooling ** (-1 / 3) - 1),
      6,
    )
  })
})
