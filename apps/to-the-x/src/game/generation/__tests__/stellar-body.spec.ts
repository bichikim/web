import {describe, expect, it} from 'vitest'
import {stellarBody} from '../stellar-body'

describe('stellarBody', () => {
  it('should keep a living massive O star distinct from a black hole of the same mass', () => {
    const living = stellarBody(40, 0.001, 'main-sequence')
    const remnant = stellarBody(40, 1, 'black-hole')
    expect(living).toMatchObject({kind: 'main-sequence', mass: 40, spectral: 'O'})
    expect(living.temperature).toBeGreaterThan(30000)
    expect(living.luminosity).toBeGreaterThan(0)
    expect(remnant).toMatchObject({kind: 'black-hole', luminosity: 0, mass: 40})
  })
})
