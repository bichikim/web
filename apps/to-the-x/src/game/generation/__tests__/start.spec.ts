/** @vitest-environment node */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {generateStart} from '../start'
import * as galaxy from '../galaxy'
import * as universe from '../universe'
import * as random from '../random'
import type {Planet, SystemMarker} from '../../types'

const generated = universe.generateSystem(731, 's-0')
const seededRandom = random.createRandom
afterEach(() => vi.restoreAllMocks())

const routeWorld = (destination: Partial<Planet> = {}) => {
  const systems: SystemMarker[] = [
    {id: 's-0', name: 'isolated', x: 0, y: 0},
    {id: 's-1', name: 'connected', x: 0.5, y: 0},
    {id: 's-2', name: 'destination', x: 0.51, y: 0},
  ]
  const worlds = systems.map((marker, index) => {
    const planet: Planet = {
      ...generated.planets[0],
      deposits: {'energy-source': 100, food: 200, metal: 200, rare: 0},
      drones: 'none',
      formation: {
        ...generated.planets[0].formation!,
        kind: 'rocky',
        radius: index === 2 ? 1 : 2,
        temperature: 255,
      },
      habitat: 0.9,
      id: `${marker.id}-1`,
      maxSpace: index === 2 ? 6 : 18,
      naturalFood: {capacity: 200, minimum: 20},
      regeneration: 10,
      space: index === 2 ? 6 : 18,
      system: marker.id,
      years: 2000,
      ...(index === 2 ? destination : {}),
    }
    return {planets: [planet], star: {...generated.star, system: marker.id}}
  })
  vi.spyOn(random, 'createRandom').mockImplementation((seed, key) =>
    key.startsWith('colony-surface:') ? seededRandom(seed, key) : () => 0,
  )
  vi.spyOn(galaxy, 'galaxyCatalog').mockReturnValue({
    byId: new Map(systems.map((marker) => [marker.id, marker])),
    lightYearsPerUnit: 1,
    nearest: () => undefined,
    systems,
    visible: () => systems,
  })
  vi.spyOn(galaxy, 'systemDistance').mockImplementation((_world, from, to) =>
    Math.abs(
      systems.findIndex((marker) => marker.id === from) -
        systems.findIndex((marker) => marker.id === to),
    ) === 1 &&
    from !== 's-0' &&
    to !== 's-0'
      ? 7
      : 350,
  )
  vi.spyOn(universe, 'generateSystem').mockImplementation(
    (_seed, system) => worlds.find((world) => world.star.system === system)!,
  )
  return worlds
}

describe('generateStart', () => {
  it('should reject an unavailable composition without reusing another choice from the same catalog', () => {
    const worlds = routeWorld()
    for (const world of worlds) {
      world.star.companions = []
    }
    const source = {galaxy: 'spiral' as const, seed: 731}
    const start = generateStart(source, 'single')
    expect(start.origin.system).toBe('s-1')
    expect(() => generateStart(source, 'close-binary')).toThrow()
    expect(generateStart(source, 'single')).toEqual(start)
  })
  it('should skip homes below 90 percent and accept the exact boundary without altering planets', () => {
    const worlds = routeWorld()
    const unsuitable = {...worlds[0].planets[0], habitat: 0.9 - Number.EPSILON}
    worlds[0] = {...worlds[0], planets: [unsuitable]}
    vi.mocked(galaxy.systemDistance).mockImplementation((_world, from, to) => (from === to ? 0 : 7))
    const start = generateStart({galaxy: 'spiral', seed: 731})
    expect(start.origin.system).toBe('s-1')
    expect(start.planets.find((planet) => planet.id === start.origin.planet)?.habitat).toBe(0.9)
    expect(worlds[0].planets[0]).toEqual(unsuitable)
  })
  it('should retain an available survival route when the seeded target exceeds the natural supply', () => {
    routeWorld()
    vi.spyOn(random, 'createRandom').mockImplementation((seed, stream) =>
      stream.startsWith('colony-surface:')
        ? seededRandom(seed, stream)
        : () => (stream === 'survival-paths' ? 0.99 : 0),
    )
    expect(generateStart({galaxy: 'spiral', seed: 731}).origin.system).toBe('s-1')
  })
  it('should skip a home system with a second 90 percent world and keep outpost candidates', () => {
    const worlds = routeWorld()
    const first = worlds[0].planets[0]
    const second = worlds[1].planets[0]
    worlds[0].planets.push({...first, habitat: 0.95, id: 's-0-2'})
    worlds[1].planets.push({...second, habitat: 0.89, id: 's-1-2'})
    vi.mocked(galaxy.systemDistance).mockImplementation((_world, from, to) => (from === to ? 0 : 7))
    const start = generateStart({galaxy: 'spiral', seed: 731})
    expect(start.origin.system).toBe('s-1')
    expect(start.planets.find((planet) => planet.id === 's-1-2')?.habitat).toBe(0.89)
  })
  it('should skip an isolated home without changing the generated destination or disclosing it', () => {
    const worlds = routeWorld()
    const start = generateStart({galaxy: 'spiral', seed: 731})
    expect(start.origin.system).toBe('s-1')
    expect(start.planets).toEqual(worlds[1].planets)
    expect(start.planets.some((planet) => planet.system === 's-2')).toBe(false)
    expect(worlds[2].planets[0]).toMatchObject({colony: false, population: 0, surveyed: false})
  })

  it.each([
    {habitat: 0.1},
    {drones: 'sleeping' as const},
    {space: 2},
    {years: 999},
    {regeneration: 0},
    {deposits: {'energy-source': 5, food: 200, metal: 200, rare: 0}},
    {deposits: {'energy-source': 100, food: 20, metal: 200, rare: 0}},
    {formation: {...generated.planets[0].formation!, kind: 'rocky' as const, temperature: 100}},
  ])('should reject a catalog without a sustainable reachable destination: %j', (destination) => {
    routeWorld(destination)
    expect(() => generateStart({galaxy: 'spiral', seed: 731})).toThrow()
  })

  it.each([0, 1, 17, 42, 731, 732, 2147483647, 4294967295])(
    'should find a viable unchanged generated starting world for seed %i',
    (seed) => {
      const start = generateStart({galaxy: 'spiral', seed})
      const home = start.planets.find((planet) => planet.id === start.origin.planet)!
      expect(home.formation?.kind).toBe('rocky')
      expect(home.habitat).toBeGreaterThanOrEqual(0.9)
      expect(start.planets.filter((planet) => Math.round(planet.habitat * 100) >= 90)).toEqual([
        home,
      ])
      expect(home.maxSpace).toBeGreaterThanOrEqual(10)
      expect(start.candidate).not.toBe(start.origin.system)
    },
  )
})
