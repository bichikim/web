/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateSystem} from '../universe'
import {binaryStar as primary} from './binary-star'
describe('generateSystem wide binaries', () => {
  it('should form independent uniquely identified planetary systems around both stars', () => {
    const world = generateSystem(731, primary.system, primary)
    const main = world.planets.filter((body) => body.host === 'star:binary')
    const secondary = world.planets.filter((body) => body.host === 'star:binary:1')
    for (const group of [main, secondary]) {
      expect(
        group.filter((body) => body.belt === undefined && body.satellite === undefined).length,
      ).toBeGreaterThan(0)
      expect(group.every((body) => body.system === primary.system)).toBe(true)
    }
    expect(new Set(world.planets.map((body) => body.id)).size).toBe(world.planets.length)
    expect(world.star).toEqual(primary)
    expect(generateSystem(731, primary.system, primary)).toEqual(world)
    for (const body of secondary.filter((planet) => planet.formation !== null)) {
      expect(body.formation!.hostMass).toBe(0.8)
      expect(body.formation!.period).toBeCloseTo(Math.sqrt(body.formation!.orbit ** 3 / 0.8))
    }
  })
  it.each([0, 0.5, 0.8])(
    'should keep each host inside its own stability boundary at binary eccentricity %s',
    (eccentricity) => {
      const star = {...primary, companions: [{...primary.companions![0], eccentricity}]}
      const {planets} = generateSystem(731, star.system, star)
      const limits = [0.8, 1].map((mass) => {
        const ratio = mass / 1.8
        return (
          100 *
          (0.464 -
            0.38 * ratio -
            0.631 * eccentricity +
            0.586 * ratio * eccentricity +
            0.15 * eccentricity ** 2 -
            0.198 * ratio * eccentricity ** 2)
        )
      })
      for (const body of planets) {
        const outer = limits[body.host === 'star:binary:1' ? 1 : 0]
        if (body.formation === null) {
          expect(body.belt!.outer).toBeLessThanOrEqual(outer)
        } else {
          expect(body.formation.orbit * (1 + body.formation.eccentricity)).toBeLessThanOrEqual(
            outer,
          )
        }
      }
    },
  )
  it('should retain a shared circumbinary disk for close binaries', () => {
    const star = {
      ...primary,
      companions: [{...primary.companions![0], eccentricity: 0, orbit: 0.1}],
    }
    const {planets} = generateSystem(731, star.system, star)
    expect(planets.length).toBeGreaterThan(0)
    expect(planets.every((body) => body.host === undefined)).toBe(true)
    expect(
      planets
        .filter((body) => body.formation !== null)
        .every((body) => body.formation!.hostMass === 1.8),
    ).toBe(true)
  })
})
