/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {naturalFoodChange} from '../natural-food-change'

describe('naturalFoodChange', () => {
  const planet = {deposits: {food: 10}, naturalFood: {capacity: 100, minimum: 10}, regeneration: 4}
  it('should neither grow nor decline at the exact maintenance threshold', () => {
    expect(naturalFoodChange(planet)).toBe(0)
    expect(naturalFoodChange({...planet, deposits: {food: 11}})).toBeGreaterThan(0)
    expect(naturalFoodChange({...planet, deposits: {food: 9}})).toBeLessThan(0)
  })
  it('should require restoration at zero despite a positive growth rate', () => {
    expect(naturalFoodChange({...planet, deposits: {food: 0}})).toBe(0)
  })
  it('should preserve legacy growth without interpreting an existing large stock as overflow', () => {
    expect(naturalFoodChange({...planet, naturalFood: undefined})).toBe(4)
  })
})
