import {describe, expect, it} from 'vitest'
import {zoomMotion} from '../zoom-motion'

describe('zoomMotion', () => {
  it('should accelerate a rapid same-direction sequence and reset after a pause or reversal', () => {
    const first = zoomMotion({factor: 1.2, scale: 100, time: 0})
    const second = zoomMotion({factor: 1.2, previous: first.gesture, scale: 100, time: 50})
    const paused = zoomMotion({factor: 1.2, previous: second.gesture, scale: 100, time: 500})
    const reversed = zoomMotion({factor: 1 / 1.2, previous: second.gesture, scale: 100, time: 100})
    expect(first.scale).toBeCloseTo(120)
    expect(second.scale).toBeGreaterThan(first.scale)
    expect(paused.scale).toBeCloseTo(first.scale)
    expect(reversed.scale).toBeCloseTo(100 / 1.2)
  })

  it('should accelerate only within the scale gap while retaining precise local and galaxy zoom', () => {
    const range = {end: 10000, start: 100}
    const galaxy = zoomMotion({factor: 1.1, range, scale: 10, time: 0})
    const gap = zoomMotion({factor: 1.1, range, scale: 1000, time: 0})
    const system = zoomMotion({factor: 1.1, range, scale: 100000, time: 0})
    expect(galaxy.scale).toBeCloseTo(11)
    expect(gap.scale / 1000).toBeGreaterThan(1.5)
    expect(system.scale).toBeCloseTo(110000)
  })
  it('should keep small slow movements precise instead of accumulating unlimited acceleration', () => {
    let motion = zoomMotion({factor: 1.005, scale: 100, time: 0})
    for (let index = 1; index < 100; index += 1) {
      motion = zoomMotion({factor: 1.005, previous: motion.gesture, scale: 100, time: index * 100})
    }
    expect(motion.scale).toBeLessThan(100.6)
  })

  it('should combine both gains and bound the largest step in either direction', () => {
    const range = {end: 1000000, start: 1}
    const first = zoomMotion({factor: 1.1, range, scale: 1000, time: 0})
    const accelerated = zoomMotion({
      factor: 1.1,
      previous: first.gesture,
      range,
      scale: 1000,
      time: 40,
    })
    expect(accelerated.scale).toBeGreaterThan(first.scale)
    const inward = zoomMotion({factor: 1e9, range, scale: 1000, time: 0})
    const outward = zoomMotion({factor: 1e-9, range, scale: 1000, time: 0})
    expect(inward.scale / 1000).toBeLessThanOrEqual(4)
    expect(1000 / outward.scale).toBeLessThanOrEqual(4)
  })

  it('should stop at the edge of the gap rather than overshooting a detailed view', () => {
    const range = {end: 10000, start: 100}
    const outward = zoomMotion({factor: 0.01, range, scale: 101, time: 0})
    const inward = zoomMotion({factor: 100, range, scale: 9900, time: 0})
    expect(outward.scale).toBeCloseTo(range.start)
    expect(inward.scale).toBeCloseTo(range.end)
  })

  it('should leave invalid or empty inputs unchanged without adding momentum', () => {
    for (const factor of [0, -1, Number.NaN, Infinity, 1]) {
      expect(zoomMotion({factor, scale: 100, time: 0}).scale).toBe(100)
    }
    expect(
      zoomMotion({factor: 1.2, range: {end: 10, start: 100}, scale: 100, time: 0}).scale,
    ).toBeCloseTo(120)
  })
})
