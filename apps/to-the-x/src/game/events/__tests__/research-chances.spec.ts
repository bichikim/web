import {describe, expect, it} from 'vitest'
import {researchChances} from '../research-chances'

describe('researchChances', () => {
  it('should scale the maximum bonus across the normalized research range and preserve a total of 100', () => {
    expect(researchChances({failure: 20, partial: 30, success: 50}, 6)).toMatchObject({
      base: {failure: 20, partial: 30, success: 50},
      bonus: 15,
      effective: {failure: 14, partial: 21, success: 65},
      level: 6,
    })
  })
  it('should describe the current level against an explicit ceiling and capability scale', () => {
    const result = researchChances({failure: 25, partial: 25, success: 50}, 8)
    expect(result.minimumLevel).toBe(0)
    expect(result.maximumLevel).toBe(10)
    expect(result.scale.map((stage) => stage.level)).toEqual([0, 2, 4, 6, 8, 10])
    expect(result.scale.find((stage) => stage.level === 8)?.meaning).toContain('응용')
  })
  it('should support fractional normalized levels from a finer game research scale', () => {
    expect(researchChances({failure: 25, partial: 25, success: 50}, 5.3)).toMatchObject({
      bonus: 13,
      effective: {failure: 18, partial: 19, success: 63},
      level: 5.3,
    })
  })
  it('should cap research gains without reducing already higher base odds', () => {
    expect(researchChances({failure: 10, partial: 0, success: 90}, 10).effective).toEqual({
      failure: 5,
      partial: 0,
      success: 95,
    })
    expect(researchChances({failure: 1, partial: 0, success: 99}, 10).bonus).toBe(0)
    expect(researchChances({failure: 0, partial: 0, success: 100}, 10).effective).toEqual({
      failure: 0,
      partial: 0,
      success: 100,
    })
  })
})
