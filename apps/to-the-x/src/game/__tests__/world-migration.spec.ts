import {createBeltGame} from './fixtures/asteroids'
import {describe, expect, it} from 'vitest'
import {createReadyGame} from './fixtures/departure'
import {decodeSave, encodeSave} from '../save'
import {galaxyCatalog} from '../generation/galaxy'
import {createNameGenerator} from '../generation/names'
import {createGame} from '../create'
const NAMED = ['home', 'iris', 'lyra', 'charon']
const legacySave = () => {
  const state = createReadyGame({cause: 'flare', seed: 731})
  const rename = (system: string) => NAMED[Number(system.slice('s-'.length))] ?? system
  const planetId = (id: string) =>
    id.replace(/^s-([0-3])-/u, (_match, index: string) => `${NAMED[Number(index)]}-`)
  return {
    ...state,
    candidate: undefined,
    discoveries: state.discoveries.map((entry) => ({...entry, system: rename(entry.system)})),
    generation: 2,
    location: {kind: 'orbit' as const, planet: 'home-world', system: 'home'},
    origin: undefined,
    planets: state.planets.map((planet) => ({
      ...planet,
      buildings: planet.buildings.map((building) => ({
        ...building,
        id: building.id.replace(planet.id, planetId(planet.id)),
      })),
      host: undefined,
      id: planetId(planet.id),
      name: planet.id === 'home-world' ? '아르카 프라임' : '이리스 행성',
      system: rename(planet.system),
    })),
    routes: state.routes.map((route, index) => ({
      ...route,
      from: rename(route.from),
      progress: index === 0 ? 7 : 0,
      to: rename(route.to),
    })),
    stars: state.stars.map((star) => ({...star, system: rename(star.system)})),
  }
}
describe('legacy world migration', () => {
  it('should add missing belts to an existing system without replacing its planets or mined stocks', () => {
    const state = createBeltGame()
    const planets = state.planets.filter((planet) => planet.belt === undefined)
    const restored = decodeSave(
      JSON.stringify({
        ...state,
        generation: 5,
        location: {kind: 'orbit', planet: state.origin.planet, system: state.origin.system},
        planets,
      }),
    )!
    expect(restored).not.toBeNull()
    expect(restored.planets.filter((planet) => planet.belt === undefined)).toEqual(planets)
    const belt = restored.planets.find((planet) => planet.belt !== undefined)!
    expect(belt).toBeDefined()
    const mined = {
      ...restored,
      planets: restored.planets.map((planet) =>
        planet.id === belt.id
          ? {
              ...planet,
              deposits: {...planet.deposits, metal: 0},
              explorationRoll: {occurred: false, turn: 1},
              surveyed: true,
            }
          : planet,
      ),
    }
    expect(decodeSave(encodeSave(mined))).toEqual(mined)
  })
  it('should assign the retained coordinate model to a save without morphology metadata', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const restored = decodeSave(JSON.stringify({...state, galaxy: undefined}))!
    expect(restored.galaxy).toBe('legacy')
    expect(restored.origin).toEqual(state.origin)
    expect(restored.planets).toEqual(state.planets)
    expect(galaxyCatalog(restored)).toBe(galaxyCatalog({galaxy: 'legacy', seed: state.seed}))
  })
  it('should relabel numbered planets without rebuilding their physical world or supplies', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const previous = {
      ...state,
      planets: state.planets.map((planet) => ({
        ...planet,
        name:
          planet.belt === undefined && planet.satellite === undefined
            ? `항성 4093 ${Number(planet.id.slice(planet.system.length + 1))}`
            : planet.name,
      })),
    }
    const restored = decodeSave(encodeSave(previous))!
    expect(restored.origin).toEqual(state.origin)
    expect(restored.planets.map((planet) => ({...planet, name: ''}))).toEqual(
      state.planets.map((planet) => ({...planet, name: ''})),
    )
    for (const planet of restored.planets.filter(
      (planet) => planet.belt === undefined && planet.satellite === undefined,
    )) {
      const ordinal = Number(planet.id.slice(planet.system.length + 1)) - 1
      expect(planet.name).toBe(createNameGenerator(state.seed, `planets:${planet.system}`)(ordinal))
    }
  })
  it('should remove untouched fixed routes and names while retaining people, facilities and earned route work', () => {
    const previous = legacySave()
    const restored = decodeSave(JSON.stringify(previous))!
    expect(restored).not.toBeNull()
    expect(restored.generation).toBe(17)
    const home = restored.planets.find((planet) => planet.id === restored.origin.planet)!
    const oldHome = previous.planets.find((planet) => planet.id === 'home-world')!
    expect(home.population).toBe(oldHome.population)
    expect(home.warehouse).toEqual(oldHome.warehouse)
    expect(home.buildings.map(({kind, level, enabled}) => ({enabled, kind, level}))).toEqual(
      oldHome.buildings.map(({kind, level, enabled}) => ({enabled, kind, level})),
    )
    expect(restored.origin.system).toBe(`s-${(4096 - 4).toString(36)}`)
    expect(restored.routes).toHaveLength(1)
    expect(restored.routes[0].progress).toBe(7)
    expect(restored.planets.every((planet) => !/아르카|이리스|리라|카론/u.test(planet.name))).toBe(
      true,
    )
    expect(restored.stars.every((star) => galaxyCatalog(restored).byId.has(star.system))).toBe(true)
    expect(restored.location).toMatchObject({planet: home.id, system: home.system})
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should retain active warp endpoints and the selected route task when old identifiers are remapped', () => {
    const previous = {
      ...legacySave(),
      location: {from: 'home', kind: 'warp' as const, remaining: 2, surveyed: false, to: 'iris'},
      routeTask: {allocation: 8, target: 'iris'},
    }
    const restored = decodeSave(JSON.stringify(previous))!
    expect(restored.location.kind).toBe('warp')
    if (restored.location.kind !== 'warp') {
      return
    }
    expect(restored.location.from).toBe(restored.origin.system)
    expect(restored.routeTask?.target).toBe(restored.location.to)
    expect(restored.location.remaining).toBe(1)
    expect(restored.routes).toHaveLength(1)
    const destination = restored.location.to
    expect(restored.planets.some((planet) => planet.system === destination)).toBe(true)
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
})
