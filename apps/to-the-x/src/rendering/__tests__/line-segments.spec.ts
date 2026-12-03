import {describe, expect, it} from 'vitest'
import {lineSegments} from '../line-segments'

const bounds = {bottom: 100, left: 0, right: 100, top: 0}
describe('lineSegments', () => {
  it('should clip a solid line to the viewport', () => {
    expect(lineSegments({x: -50, y: 50}, {x: 150, y: 50}, bounds)).toEqual([
      {from: {x: 0, y: 50}, to: {x: 100, y: 50}},
    ])
    expect(lineSegments({x: -10, y: 0}, {x: -10, y: 100}, bounds)).toEqual([])
  })
  it('should bound dashed geometry by the visible viewport even at extreme zoom', () => {
    const segments = lineSegments({x: -1e9, y: 50}, {x: 1e9, y: 50}, bounds, {dash: 6, gap: 4})
    expect(segments.length).toBeGreaterThan(0)
    expect(segments.length).toBeLessThanOrEqual(11)
    for (const segment of segments) {
      expect(segment.from.x).toBeGreaterThanOrEqual(0)
      expect(segment.to.x).toBeLessThanOrEqual(100)
      expect(segment.to.x - segment.from.x).toBeCloseTo(6, 5)
    }
  })
})
