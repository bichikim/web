import {galaxyCatalog} from '../generation/galaxy'
import {generateSystem} from '../generation/universe'
/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {decodeSave, encodeSave} from '../save'

describe('createGame', () => {
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should retain selected %s morphology when saved and restored',
    (galaxy) => {
      const state = createGame({cause: 'flare', galaxy, seed: 731})
      expect(state.galaxy).toBe(galaxy)
      const restored = decodeSave(encodeSave(state))!
      expect(restored.galaxy).toBe(galaxy)
      expect(restored.origin).toEqual(state.origin)
      expect(galaxyCatalog(restored)).toBe(galaxyCatalog(state))
    },
  )
  it('should resolve random morphology reproducibly and permit more than one shape across seeds', () => {
    const worlds = [0, 1, 17, 731].map((seed) => createGame({cause: 'flare', seed}))
    expect(new Set(worlds.map((state) => state.galaxy)).size).toBeGreaterThan(1)
    expect(createGame({cause: 'flare', galaxy: 'random', seed: 731}).galaxy).toBe(
      worlds.at(-1)!.galaxy,
    )
  })
  it('should start in a developed home surrounded by generated planets and preserve the world on reload', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    expect(home).toMatchObject({colony: true, population: 200, surveyed: true})
    expect(home.formation?.kind).toBe('rocky')
    expect(state.mothership.kind).toBe('unbuilt')
    expect(state.stars).toHaveLength(1)
    expect(
      state.planets.filter((planet) => planet.system === state.origin.system).length,
    ).toBeGreaterThan(1)
    expect(decodeSave(encodeSave(state))).toEqual(state)
  })

  it('should change physical worlds with the seed while keeping disaster choice separate', () => {
    const first = createGame({cause: 'flare', seed: 731})
    const otherCause = createGame({cause: 'collapse', seed: 731})
    const otherSeed = createGame({cause: 'flare', seed: 732})
    expect(otherCause.stars).toEqual(first.stars)
    expect(otherCause.planets.map((planet) => planet.formation)).toEqual(
      first.planets.map((planet) => planet.formation),
    )
    expect(otherSeed.stars).not.toEqual(first.stars)
    expect(otherSeed.planets.map((planet) => planet.formation)).not.toEqual(
      first.planets.map((planet) => planet.formation),
    )
  })
  it('should assign procedural home and candidate roles without predefined routes or physical exceptions', () => {
    const worlds = [17, 731, 732].map((seed) => createGame({cause: 'flare', seed}))
    for (const state of worlds) {
      const catalog = galaxyCatalog(state)
      expect(catalog.systems.every((system) => system.id.startsWith('s-'))).toBe(true)
      expect(catalog.byId.has(state.origin.system)).toBe(true)
      expect(catalog.byId.has(state.candidate)).toBe(true)
      expect(state.candidate).not.toBe(state.origin.system)
      expect(state.routes).toEqual([])
      const home = state.planets.find((planet) => planet.id === state.origin.planet)!
      const generated = generateSystem(state.seed, state.origin.system)
      expect(home.formation).toEqual(
        generated.planets.find((planet) => planet.id === home.id)?.formation,
      )
      expect(
        state.planets.some((planet) => /아르카|이리스|리라|카론|에덴|탈라사/u.test(planet.name)),
      ).toBe(false)
    }
    expect(new Set(worlds.map((state) => state.origin.system)).size).toBeGreaterThan(1)
  })
})
