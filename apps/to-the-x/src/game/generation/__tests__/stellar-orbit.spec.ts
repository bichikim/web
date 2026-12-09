/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {stellarOrbit} from '../stellar-orbit'
import {createRandom} from '../random'
describe('stellarOrbit', () => {
  it.each([0, 0.3, 0.8])(
    'should locate the seeded mean anomaly on an eccentricity %s ellipse',
    (eccentricity) => {
      for (const seed of Array.from({length: 32}, (_, index) => index)) {
        const phase = stellarOrbit(seed, 'binary:1', eccentricity)
        const random = createRandom(seed, 'stellar-layout:binary:1')
        expect(phase.rotation).toBe(random() * Math.PI * 2)
        const mean = random() * Math.PI * 2
        const x = phase.x * Math.cos(phase.rotation) + phase.y * Math.sin(phase.rotation)
        const y = -phase.x * Math.sin(phase.rotation) + phase.y * Math.cos(phase.rotation)
        const angle = Math.atan2(y / Math.sqrt(1 - eccentricity ** 2), x + eccentricity)
        const anomaly = angle < 0 ? angle + Math.PI * 2 : angle
        expect(anomaly - eccentricity * Math.sin(anomaly)).toBeCloseTo(mean, 8)
        expect(stellarOrbit(seed, 'binary:1', eccentricity)).toEqual(phase)
      }
    },
  )
})
