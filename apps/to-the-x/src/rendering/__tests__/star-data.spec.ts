import {describe, expect, it} from 'vitest'
import {starData} from '../star-data'

describe('starData', () => {
  it('should preserve a tiny star gap by subtracting the camera origin before GPU conversion', () => {
    const markers = [
      {id: 's-0', name: '하나', x: 0.5, y: 0.5},
      {id: 's-1', name: '둘', x: 0.5 + 1e-10, y: 0.5},
    ]
    const data = starData(markers, {x: 350, y: 210}, {x: 1e8, y: 1e8})
    expect(data[0]).toBe(0)
    expect(data[3]).toBeCloseTo(7, 3)
    expect(data[4]).toBe(0)
  })
})
