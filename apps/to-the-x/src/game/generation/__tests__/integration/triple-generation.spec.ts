/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateSystem} from '../../universe'
import {createDisk} from '../../protoplanetary-disk'
describe('generated circumtriple systems', () => {
  it('should produce one shared stable planetary region without separate stellar hosts', () => {
    const triples = []
    for (let index = 0; index < 4096; index += 1) {
      const world = generateSystem(731, `s-${index.toString(36)}`)
      if (world.star.planetaryOrbit === 'circumtriple') {
        triples.push(world)
        const disk = createDisk(731, world.star)
        expect(world.star.companions).toHaveLength(2)
        expect(world.planets.every((body) => body.host === undefined)).toBe(true)
        for (const planet of world.planets.filter((body) => body.formation !== null)) {
          expect(planet.formation!.hostMass).toBe(disk.mass)
          expect(
            planet.formation!.orbit * (1 - planet.formation!.eccentricity),
          ).toBeGreaterThanOrEqual(disk.inner)
          expect(
            planet.formation!.orbit * (1 + planet.formation!.eccentricity),
          ).toBeLessThanOrEqual(disk.outer)
        }
      }
    }
    expect(triples.length).toBeGreaterThan(0)
  }, 20000)
})
