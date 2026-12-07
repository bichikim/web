import {describe, expect, it} from 'vitest'
import {surfaceLight} from '../surface-light'
describe('surfaceLight', () => {
  it('should point the lit hemisphere toward the actual star position', () => {
    expect(surfaceLight({x: 100, y: 0}, [{luminosity: 1, x: 0, y: 0}])).toEqual({x: -1, y: 0})
    expect(surfaceLight({x: 0, y: 100}, [{luminosity: 1, x: 0, y: 0}])).toEqual({x: 0, y: -1})
  })
  it('should combine luminous components and ignore a dark companion', () => {
    const direction = surfaceLight({x: 0, y: 0}, [
      {luminosity: 10, x: 0, y: 100},
      {luminosity: 1, x: 100, y: 0},
      {luminosity: 0, x: -1, y: 0},
    ])!
    expect(direction.x).toBeCloseTo(1 / Math.sqrt(101))
    expect(direction.y).toBeCloseTo(10 / Math.sqrt(101))
  })
  it('should omit directional shadows for absent, balanced or coincident illumination', () => {
    expect(surfaceLight({x: 0, y: 0}, [])).toBeNull()
    expect(surfaceLight({x: 0, y: 0}, [{luminosity: 1, x: 0, y: 0}])).toBeNull()
    expect(
      surfaceLight({x: 0, y: 0}, [
        {luminosity: 1, x: -100, y: 0},
        {luminosity: 1, x: 100, y: 0},
      ]),
    ).toBeNull()
  })
})
