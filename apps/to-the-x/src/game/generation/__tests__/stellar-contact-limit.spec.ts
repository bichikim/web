/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {stellarBody} from '../stellar-body'
import {stellarContactLimit} from '../stellar-contact-limit'
describe('stellarContactLimit', () => {
  it('should allow detached compact pairs while keeping both stars inside their Roche lobes', () => {
    const star = stellarBody(1, 1)
    const minimum = stellarContactLimit(star, star, 0)
    expect(minimum).toBeGreaterThan(2 * 0.00465047)
    expect(minimum).toBeCloseTo(0.014727, 5)
    expect(minimum).toBeLessThan(0.05)
  })
  it('should preserve pericentre clearance for eccentric pairs and account for stellar size', () => {
    const star = stellarBody(1, 1)
    const larger = stellarBody(2, 1)
    expect(stellarContactLimit(star, star, 0.5)).toBeCloseTo(2 * stellarContactLimit(star, star, 0))
    expect(stellarContactLimit(star, larger, 0)).toBeGreaterThan(stellarContactLimit(star, star, 0))
  })
})
