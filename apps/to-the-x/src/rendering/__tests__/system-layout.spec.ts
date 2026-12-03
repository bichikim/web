import {describe, expect, it} from 'vitest'
import {GALAXY_FRAME, galaxyCatalog} from '../../game/generation/galaxy'
import {generateSystem} from '../../game/generation/universe'
import {generateStar} from '../../game/generation/star'
import {createRandom} from '../../game/generation/random'
import {layoutPlanets} from '../../game/generation/layout'
import {SYSTEM_DISPLAY, systemLayout} from '../system-layout'
import {stellarLayout} from '../stellar-layout'

const populated = {
  galaxy: 'spiral' as const,
  planets: generateSystem(731, 's-5k').planets,
  seed: 731,
}
// Build the galaxy fixture outside assertions; this test targets diagram transitions rather than catalog generation.
galaxyCatalog(populated)
const wide = generateSystem(731, 's-1', generateStar('s-1', createRandom(731, 's-1')))

describe('systemLayout', () => {
  it.each([1, 100])('should fit a wide companion at %sx distance before fading', (distance) => {
    const star = {
      ...wide.star,
      companions: wide.star.companions!.map((body) => ({...body, orbit: body.orbit * distance})),
    }
    const world = {...populated, planets: wide.planets, stars: [star]}
    const id = star.system
    const glyphs = stellarLayout(world, id)
    const layout = systemLayout(world, id)
    const without = systemLayout({...world, stars: [{...star, companions: []}]}, id)
    // The full system fits while local detail is still fully opaque, before the fade starts.
    const scale = layout.scale * layout.end * 2
    for (const glyph of glyphs) {
      expect((Math.abs(glyph.x - GALAXY_FRAME.width / 2) + glyph.radius) * scale).toBeLessThan(
        GALAXY_FRAME.width / 2 - 32,
      )
      expect((Math.abs(glyph.y - GALAXY_FRAME.height / 2) + glyph.radius) * scale).toBeLessThan(
        GALAXY_FRAME.height / 2 - 32,
      )
    }
    expect(layout.end / layout.zoom).toBeLessThan(without.end / without.zoom)
    expect(layout.enter).toBeLessThan(layout.end)
  })
  it('should keep the expanded outermost orbit visible before fading into the galaxy', () => {
    const world = populated
    const positions = layoutPlanets(world.planets, SYSTEM_DISPLAY)
    const radius = Math.max(...positions.map((position) => position.distance + position.radius))
    const layout = systemLayout(world, 's-5k')
    expect(radius * layout.scale * layout.end).toBeLessThan(GALAXY_FRAME.height / 2)
    expect(layout.enter).toBeLessThan(systemLayout({galaxy: 'spiral', seed: 731}, 's-5k').enter)
  })
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should keep %s system footprints well below their closest interstellar separation',
    (galaxy) => {
      const world = {galaxy, seed: 731}
      const catalog = galaxyCatalog(world)
      for (const id of ['s-0', 's-a', 's-1j5']) {
        const star = catalog.byId.get(id)!
        const nearest = catalog.systems
          .filter((marker) => marker.id !== id)
          .reduce(
            (distance, marker) =>
              Math.min(distance, Math.hypot((star.x - marker.x) * 700, (star.y - marker.y) * 420)),
            Infinity,
          )
        const layout = systemLayout(world, id)
        expect(GALAXY_FRAME.width * layout.scale).toBeLessThanOrEqual(nearest * 0.010001)
        expect(layout.enter).toBeGreaterThan(1000)
        expect(layout.zoom * layout.scale).toBeCloseTo(1.25)
      }
    },
  )
})
