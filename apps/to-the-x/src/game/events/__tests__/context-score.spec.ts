import {describe, expect, it} from 'vitest'
import {expandContextScore, normalizeContextScore} from '../context-score'

describe('context score', () => {
  it('should normalize different game ranges to the same 0–10 scale with decimal precision', () => {
    expect(normalizeContextScore(50, {maximum: 100, minimum: 0})).toBe(5)
    expect(normalizeContextScore(250, {maximum: 500, minimum: 0})).toBe(5)
    expect(normalizeContextScore(53, {maximum: 100, minimum: 0})).toBe(5.3)
    expect(normalizeContextScore(0, {maximum: 10, minimum: -10})).toBe(5)
    expect(normalizeContextScore(8, {maximum: 500, minimum: 0})).toBe(0.16)
  })
  it('should clamp external values to the declared limits and expand scores without changing physical units', () => {
    expect(normalizeContextScore(-20, {maximum: 100, minimum: 0})).toBe(0)
    expect(normalizeContextScore(200, {maximum: 100, minimum: 0})).toBe(10)
    expect(expandContextScore(5.3, {maximum: 100, minimum: 0})).toBe(53)
    expect(expandContextScore(0.16, {maximum: 500, minimum: 0})).toBe(8)
  })
  it('should reject non-finite data and ranges with no positive span', () => {
    expect(() => normalizeContextScore(Number.NaN, {maximum: 100, minimum: 0})).toThrow()
    expect(() => normalizeContextScore(1, {maximum: 10, minimum: 10})).toThrow()
    expect(() => expandContextScore(5, {maximum: 0, minimum: 10})).toThrow()
  })
})
