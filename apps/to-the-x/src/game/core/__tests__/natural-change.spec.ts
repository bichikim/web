/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {naturalChange} from '../natural-change'
describe('naturalChange', () => {
  it('should apply the same maintenance threshold to population and ecological resources', () => {
    expect(naturalChange({amount: 10, decay: 2, growth: 2, minimum: 10})).toBe(0)
    expect(naturalChange({amount: 11, decay: 2, growth: 2, minimum: 10})).toBe(2)
    expect(naturalChange({amount: 9, decay: 2, growth: 2, minimum: 10})).toBeLessThan(0)
    expect(naturalChange({amount: 0, decay: 2, growth: 2, minimum: 10})).toBe(0)
  })
})
