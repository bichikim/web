/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../../../game/create'
import {generateSystem} from '../../../game/generation/universe'
import {generateStar} from '../../../game/generation/star'
import {createRandom} from '../../../game/generation/random'
import {planetaryHosts} from '../../../game/generation/planetary-hosts'
import {layoutSystemPlanets} from '../../../game/generation/system-layout'
import {decodeSave, encodeSave} from '../../../game/save'
import type {GameState} from '../../../game/types'
import {SYSTEM_CENTER} from '../../../game/generation/layout'
import {stellarLayout} from '../../stellar-layout'
import {SYSTEM_DISPLAY, systemLayout} from '../../system-layout'
const SEED = 731
const SEARCH_LIMIT = 256
const initial = createGame({cause: 'flare', seed: SEED})
const samples = () => {
  const selected = new Map<string, ReturnType<typeof generateSystem>>()
  for (let index = 0; index < SEARCH_LIMIT && selected.size < 2; index += 1) {
    const id = `s-${index.toString(36)}`
    const world = generateSystem(SEED, id, generateStar(id, createRandom(SEED, id)))
    const planet = world.planets.find(
      (body) => body.formation !== null && body.satellite === undefined,
    )
    if (
      world.star.companions?.length === 1 &&
      planet !== undefined &&
      world.star.system !== initial.origin.system
    ) {
      const kind = planet.formation!.hostMass! > world.star.mass ? 'circumbinary' : 'circumprimary'
      if (!selected.has(kind)) {
        selected.set(kind, world)
      }
    }
  }
  if (selected.size !== 2) {
    throw new Error('Both binary architectures are required for this fixture')
  }
  return [...selected.entries()]
}
const sharedTriple = Array.from({length: SEARCH_LIMIT}, (_, index) =>
  generateSystem(SEED, `s-${index.toString(36)}`),
).find(
  (world) =>
    world.star.planetaryOrbit === 'circumtriple' &&
    world.planets.some((planet) => planet.formation !== null && planet.satellite === undefined),
)!
const cases = [...samples(), ['circumtriple', sharedTriple] as const]
describe('saved observed binary systems', () => {
  it.each(cases)(
    'should preserve the physical %s system and fit both planetary systems',
    async (kind, world) => {
      const system = world.star.system
      const state: GameState = {
        ...initial,
        discoveries: [
          ...initial.discoveries.filter((entry) => entry.system !== system),
          {level: 3, system, visited: true},
        ],
        location: {kind: 'orbit', planet: world.planets[0].id, system},
        phase: 'journey',
        planets: [
          ...initial.planets.filter((planet) => planet.system !== system),
          ...world.planets,
        ],
        stars: [...initial.stars.filter((star) => star.system !== system), world.star],
      }
      const before = encodeSave(state)
      const glyphs = stellarLayout(state, system)
      const layout = systemLayout(state, system)
      const hosts = planetaryHosts(state.seed, world.star)
      for (const planet of world.planets.filter(
        (body) => body.formation !== null && body.satellite === undefined,
      )) {
        const disk = hosts.find((host) => host.id === planet.host)!.disk
        expect(planet.formation!.hostMass).toBe(disk.mass)
        expect(planet.formation!.initialOrbit ?? planet.formation!.orbit).toBeGreaterThanOrEqual(
          disk.inner,
        )
        expect(planet.formation!.orbit).toBeLessThanOrEqual(disk.outer)
      }
      for (const position of layoutSystemPlanets(state, system, SYSTEM_DISPLAY)) {
        const extent =
          Math.hypot(position.center.x - SYSTEM_CENTER.x, position.center.y - SYSTEM_CENTER.y) +
          position.distance +
          position.radius
        expect(extent * layout.scale * layout.end * 2).toBeLessThan(210)
      }
      for (const glyph of glyphs) {
        const extent =
          Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius
        expect(extent * layout.scale * layout.end).toBeLessThan(210)
        if (glyph.orbit !== undefined) {
          const orbitExtent =
            Math.hypot(glyph.orbit.x - SYSTEM_CENTER.x, glyph.orbit.y - SYSTEM_CENTER.y) +
            glyph.orbit.semiMajor
          expect(orbitExtent * layout.scale * layout.end).toBeLessThan(210)
        }
      }
      if (kind === 'circumprimary') {
        const planets = layoutSystemPlanets(state, system, SYSTEM_DISPLAY).filter(
          (body) => body.planet.host !== glyphs[1].body.id,
        )
        expect(glyphs[1].x - glyphs[1].radius).toBeGreaterThan(
          SYSTEM_CENTER.x + Math.max(...planets.map((body) => body.distance + body.radius)),
        )
      }
      if (kind === 'circumtriple') {
        expect(glyphs).toHaveLength(3)
        expect(hosts).toHaveLength(1)
        expect(world.planets.every((planet) => planet.host === undefined)).toBe(true)
        const first = layoutSystemPlanets(state, system, SYSTEM_DISPLAY).find(
          (body) => body.planet.satellite === undefined && body.planet.belt === undefined,
        )!
        for (const glyph of glyphs) {
          expect(
            Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius,
          ).toBeLessThan(first.distance - first.radius)
        }
      }
      expect(encodeSave(state)).toBe(before)
      expect(decodeSave(before)).not.toBeNull()
      const directory = process.env.TO_THE_X_BINARY_OUTPUT
      if (directory !== undefined) {
        const fs = await import('node:fs/promises')
        await fs.mkdir(directory, {recursive: true})
        await fs.writeFile(
          `${directory}/${kind}.json`,
          JSON.stringify({
            glyphs,
            layout,
            positions: layoutSystemPlanets(state, system, SYSTEM_DISPLAY),
            state,
          }),
        )
      }
    },
    15000,
  )
})
