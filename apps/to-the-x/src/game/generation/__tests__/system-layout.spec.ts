/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {layoutSystemPlanets} from '../system-layout'
import {stellarLayout} from '../stellar-layout'
import {generateSystem} from '../universe'
import {binaryStar} from './binary-star'
const generated = generateSystem(731, binaryStar.system, binaryStar)
const world = {planets: generated.planets, stars: [generated.star]}
describe('layoutSystemPlanets', () => {
  it.each([{}, {fitSatellites: true, innerDistance: 224, orbitalSpacing: 10}])(
    'should centre each circumstellar orbit on its own star without intersecting the other system: %o',
    (options) => {
      const positions = layoutSystemPlanets(world, binaryStar.system, options)
      const stars = stellarLayout(world, binaryStar.system, options)
      const extents = stars.map((star) => {
        const group = positions.filter((position) => position.planet.host === star.body.id)
        expect(group.length).toBeGreaterThan(0)
        for (const position of group.filter((body) => body.planet.satellite === undefined)) {
          expect(position.center).toEqual({x: star.x, y: star.y})
          expect(Math.hypot(position.x - star.x, position.y - star.y)).toBeCloseTo(
            position.distance,
          )
        }
        return Math.max(
          ...group.map(
            (position) =>
              Math.hypot(position.center.x - star.x, position.center.y - star.y) +
              position.distance +
              position.radius,
          ),
        )
      })
      expect(Math.hypot(stars[1].x - stars[0].x, stars[1].y - stars[0].y)).toBeGreaterThan(
        extents[0] + extents[1],
      )
    },
  )
  it('should persist the canonical positions used for intra-system travel', () => {
    for (const {planet, x, y} of layoutSystemPlanets(world, binaryStar.system)) {
      expect({x, y}).toEqual({x: planet.x, y: planet.y})
    }
  })
})
