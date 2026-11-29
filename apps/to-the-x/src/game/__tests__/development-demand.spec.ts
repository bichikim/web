import {describe, expect, it} from 'vitest'
import {developmentDemand} from '../development-demand'

describe('developmentDemand', () => {
  it('should leave the basic tier free from additional operating demand', () => {
    expect(developmentDemand(1)).toEqual({consumables: 0, energy: 1, materials: 1})
  })
  it('should increase investment and operating demand faster than linear output', () => {
    const second = developmentDemand(2)
    const third = developmentDemand(3)
    expect(second.materials).toBeCloseTo(1.6)
    expect(third.materials).toBeCloseTo(2.56)
    expect(second.energy).toBeCloseTo(1.5)
    expect(third.energy).toBeCloseTo(2.25)
    expect(second.consumables).toBeCloseTo(0.1)
    expect(third.consumables).toBeCloseTo(0.3)
  })
})
