import {describe, expect, it} from 'vitest'
import {createDistribution} from '../distribution'

const SHAPES = ['spiral', 'barred', 'elliptical', 'irregular'] as const
const sample = (shape: (typeof SHAPES)[number], seed = 731) => {
  const next = createDistribution({galaxy: shape, seed})
  return Array.from({length: 6000}, () => next())
}
describe('createDistribution', () => {
  it.each(SHAPES)(
    'should reproduce bounded %s coordinates and vary them with the seed',
    (shape) => {
      const first = createDistribution({galaxy: shape, seed: 731})
      const replay = createDistribution({galaxy: shape, seed: 731})
      expect(first()).toEqual(replay())
      expect(first()).toEqual(replay())
      expect(first()).not.toEqual(createDistribution({galaxy: shape, seed: 732})())
      const points = sample(shape)
      expect(points.every(({x, y}) => x > 0 && x < 1 && y > 0 && y < 1)).toBe(true)
    },
  )
  it.each(['spiral', 'barred'] as const)(
    'should populate inter-arm space and concentrate %s stars toward the center',
    (shape) => {
      const points = sample(shape).map(({x, y}) => ({x: ((x - 0.5) * 700) / 420, y: y - 0.5}))
      const middle = points.filter(({x, y}) => Math.hypot(x, y) > 0.18 && Math.hypot(x, y) < 0.28)
      const sectors = Array.from(
        {length: 16},
        (_, index) =>
          middle.filter(
            ({x, y}) => Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 16) === index,
          ).length,
      )
      expect(Math.min(...sectors)).toBeGreaterThan(2)
      const core = points.filter(({x, y}) => Math.hypot(x, y) < 0.1).length
      const outer = points.filter(
        ({x, y}) => Math.hypot(x, y) > 0.3 && Math.hypot(x, y) < 0.4,
      ).length
      expect(core / 0.1 ** 2).toBeGreaterThan((outer / (0.4 ** 2 - 0.3 ** 2)) * 3)
    },
  )
})
