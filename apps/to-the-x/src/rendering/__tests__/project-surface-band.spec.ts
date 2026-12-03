import {describe, expect, it} from 'vitest'
import {projectSurfaceBand} from '../project-surface-band'
const band = {frequency: 1, latitude: 0, phase: 0, tilt: 0.45, wave: 0, width: 0.2}
describe('projectSurfaceBand', () => {
  it('should curve a latitude band across the visible sphere rather than draw a flat stripe', () => {
    const points = projectSurfaceBand(band).flat()
    const middle = points.filter((point) => Math.abs(point.x) < 0.05)
    const limb = points.filter((point) => Math.abs(point.x) > 0.97)
    expect(middle.length).toBeGreaterThan(0)
    expect(limb.length).toBeGreaterThan(0)
    expect(Math.max(...middle.map((point) => point.y))).toBeLessThan(-0.3)
    expect(Math.min(...limb.map((point) => point.y))).toBeGreaterThan(-0.2)
  })
  it('should close a wavy ribbon without a seam at the front meridian', () => {
    const polygons = projectSurfaceBand({...band, phase: 0.7, wave: 0.18})
    const first = polygons[0]
    const last = polygons.at(-1)!
    expect(first[0].x).toBeCloseTo(last[1].x)
    expect(first[0].y).toBeCloseTo(last[1].y)
    expect(first[3].x).toBeCloseTo(last[2].x)
    expect(first[3].y).toBeCloseTo(last[2].y)
  })
  it.each([-0.6, 0, 0.6])('should clip wavy bands to the front hemisphere at tilt %s', (tilt) => {
    const polygons = projectSurfaceBand({...band, latitude: 0.5, tilt, wave: 0.18})
    expect(polygons.length).toBeGreaterThan(0)
    for (const polygon of polygons) {
      expect(polygon.length).toBeGreaterThanOrEqual(3)
      for (const point of polygon) {
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
        expect(Math.hypot(point.x, point.y)).toBeLessThanOrEqual(1.000001)
      }
    }
  })
})
