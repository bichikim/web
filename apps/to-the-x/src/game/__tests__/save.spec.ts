import {explorationFixture} from './fixtures/exploration'
import {createGame as createFreshGame} from '../create'
import {discoverSystem} from '../discovery'
import {copyGame} from '../state'
/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame as createGame} from './fixtures/departure'
import {queueOrder} from '../orders'
import {decodeSave, encodeSave} from '../save'
import {newMothership} from '../new-mothership'
import {STATE_VERSION} from '../types'
import {generateStar} from '../generation/star'
import {createRandom} from '../generation/random'
import {PRODUCTION_STATE_VERSION} from '../save-versions'
import {developmentCapacity} from '../generation/development-area'
const initial = createFreshGame({cause: 'flare', seed: 731})
describe('save', () => {
  it.each([3, 9])(
    'should use up to %s available residents to maintain a legacy shipyard',
    (available) => {
      const state = copyGame(initial)
      const home = state.planets[0]
      const shipyard = home.buildings.find(({kind}) => kind === 'shipyard')!
      home.professions.worker += 1 - shipyard.staff
      shipyard.staff = 1
      home.population = Object.values(home.professions).reduce(
        (total, count) => total + count,
        available,
      )
      const restored = decodeSave(JSON.stringify({...state, version: 6}))!
      expect(restored.planets[0].buildings.find(({id}) => id === shipyard.id)?.staff).toBe(
        1 + available,
      )
      expect(restored.planets[0].professions.worker).toBe(home.professions.worker + available)
      expect(decodeSave(encodeSave(restored))).toEqual(restored)
    },
  )
  it('should convert saved food gathering and release retired facility staff', () => {
    const [home] = initial.planets
    const farm = home.buildings.find((building) => building.kind === 'farm')!
    const restored = decodeSave(
      JSON.stringify({
        ...initial,
        planets: [
          {
            ...home,
            buildings: [
              ...home.buildings.map((building) =>
                building.id === farm.id ? {...building, kind: 'extractor'} : building,
              ),
              {...farm, id: 'old-recycler', kind: 'recycler'},
            ],
            professions: {...home.professions, worker: home.professions.worker + farm.staff},
          },
          ...initial.planets.slice(1),
        ],
      }),
    )?.planets[0]
    expect(restored?.buildings).toEqual(home.buildings)
    expect(restored?.professions).toEqual(home.professions)
    expect(restored?.upgrades).toContain('recycling')
  })
  it('should preserve the amount of an older energy deposit and reserve without keeping fuel', () => {
    const [home] = initial.planets
    const restored = decodeSave(
      JSON.stringify({
        ...initial,
        cargo: {...initial.cargo, 'energy-source': undefined, fuel: 9},
        planets: [
          {
            ...home,
            deposits: {...home.deposits, 'energy-source': undefined, fuel: 47},
            warehouse: {...home.warehouse, 'energy-source': undefined, fuel: 13},
          },
          ...initial.planets.slice(1),
        ],
      }),
    )
    expect(restored?.cargo).toHaveProperty('energy-source', 9)
    expect(restored?.cargo).not.toHaveProperty('fuel')
    expect(restored?.planets[0].deposits).toHaveProperty('energy-source', 47)
    expect(restored?.planets[0].warehouse).toHaveProperty('energy-source', 13)
  })
  it('should restore old fuel references in both a saved exploration and its story', () => {
    const {state, event, story} = explorationFixture()
    const saved = JSON.stringify(
      {
        ...state,
        explorations: [{...event, state: {kind: 'ready', story}}],
      },
      (_key, value) => {
        if (value === 'energy-source') {
          return 'fuel'
        }
        return value === 'stock:energy-source' ? 'stock:fuel' : value
      },
    )
    const restored = decodeSave(saved)?.explorations?.[0]
    expect(restored?.context).toEqual(event.context)
    expect(restored?.state).toEqual({kind: 'ready', story})
  })
  it('should expand the home land allowance without opening existing save districts', () => {
    const [home, ...others] = initial.planets
    const restored = decodeSave(
      encodeSave({
        ...initial,
        planets: [{...home, maxSpace: home.space}, ...others],
      }),
    )
    expect(restored?.planets[0]).toMatchObject({
      buildings: home.buildings,
      maxSpace: home.maxSpace,
      space: home.space,
    })
  })

  it('should apply the land limit to older colonies while preserving developed districts', () => {
    const [home, ...others] = initial.planets
    const opened = home.maxSpace + 2
    const legacy = {
      ...initial,
      planets: [{...home, maxSpace: opened + 30, space: opened}, ...others],
      version: PRODUCTION_STATE_VERSION,
    }
    const restored = decodeSave(JSON.stringify(legacy))
    expect(restored?.planets[0]).toMatchObject({
      buildings: home.buildings,
      maxSpace: opened,
      space: opened,
    })
    expect(decodeSave(encodeSave(restored!))).toEqual(restored)
  })
  it('should retain the original building sequence when retiring facilities from older saves', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets[0]
    const count = home.buildings.length
    const legacy = {
      ...state,
      planets: state.planets.map((planet) =>
        planet.id === home.id
          ? {
              ...planet,
              buildings: [
                ...planet.buildings,
                {
                  enabled: true,
                  id: `${home.id}:build:${count + 1}`,
                  kind: 'habitat',
                  level: 1,
                  staff: 0,
                  training: null,
                },
                {
                  enabled: true,
                  id: `${home.id}:build:${count + 2}`,
                  kind: 'farm',
                  level: 1,
                  staff: 0,
                  training: null,
                },
              ],
              nextBuilding: undefined,
            }
          : planet,
      ),
    }
    const restored = decodeSave(JSON.stringify(legacy))
    expect(restored).not.toBeNull()
    expect(restored!.planets[0].nextBuilding).toBe(count + 3)
    expect(restored!.planets[0].buildings.at(-1)?.id).toBe(`${home.id}:build:${count + 2}`)
  })
  it('should retire removed ground facilities while preserving population, stock and remaining assignments', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets[0]
    const legacy = {
      ...state,
      planets: state.planets.map((planet) =>
        planet.id === home.id
          ? {
              ...planet,
              buildings: [
                ...planet.buildings,
                {
                  enabled: true,
                  id: 'old-habitat',
                  kind: 'habitat',
                  level: 2,
                  staff: 7,
                  training: null,
                },
                {
                  enabled: true,
                  id: 'old-academy',
                  kind: 'academy',
                  level: 1,
                  staff: 4,
                  training: {amount: 3, progress: 0, required: 1, source: 'population'},
                },
              ],
              professions: {
                ...planet.professions,
                crew: planet.professions.crew + 4,
                worker: planet.professions.worker + 7,
              },
            }
          : planet,
      ),
    }
    const restored = decodeSave(JSON.stringify(legacy))!
    expect(restored).not.toBeNull()
    expect(restored.planets[0].buildings).toEqual(home.buildings)
    expect(restored.planets[0].population).toBe(home.population)
    expect(restored.planets[0].warehouse).toEqual(home.warehouse)
    expect(restored.planets[0].professions).toEqual(home.professions)
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should roundtrip generated moons outside the positive canonical chart quadrant', () => {
    const state = copyGame(initial)
    discoverSystem(state, 's-3', 3, true)
    expect(state.planets.some((planet) => planet.y < 0)).toBe(true)
    expect(decodeSave(encodeSave(state))?.planets).toEqual(state.planets)
  })
  it.each([1, 2, 3])(
    'should migrate shared pauses from version %i without sharing crew pauses',
    (version) => {
      const state = copyGame(initial)
      const task = 'research:navigation'
      const fleet = [{...newMothership(state, 2), pausedTasks: [task, 'training:ship']}]
      const restored = decodeSave(
        JSON.stringify({...state, fleet, sharedPausedTasks: undefined, version}),
      )!
      expect(restored.sharedPausedTasks).toEqual([task])
      expect(restored.pausedTasks).toEqual([])
      expect(restored.fleet![0].pausedTasks).toEqual(['training:ship'])
      expect(restored.version).toBe(STATE_VERSION)
      expect(decodeSave(encodeSave(restored))).toEqual(restored)
    },
  )
  it('should reject shared pauses that exceed the player save limit after migration', () => {
    const pausedTasks = Array.from({length: 1000}, (_, index) => `research:${index}`)
    const fleet = [{...newMothership(initial, 2), pausedTasks: ['research:navigation']}]
    expect(decodeSave(JSON.stringify({...initial, fleet, pausedTasks, version: 3}))).toBeNull()
  })
  it('should store shared pauses once and keep each ship within its own save limit', () => {
    const pausedTasks = Array.from({length: 1000}, (_, index) => `craft:${index}`)
    const fleet = [{...newMothership(initial, 2), pausedTasks: ['training:ship']}]
    const state = {...initial, fleet, pausedTasks, sharedPausedTasks: ['research:navigation']}
    const text = encodeSave(state)
    expect(decodeSave(text)).toEqual(state)
    expect(JSON.parse(text).fleet[0]).not.toHaveProperty('sharedPausedTasks')
  })
  it('should reject a ship-specific task in the player shared pause list', () => {
    expect(decodeSave(encodeSave({...initial, sharedPausedTasks: ['training:ship']}))).toBeNull()
  })
  it('should roundtrip moon references and reject missing or recursive parents', () => {
    const state = copyGame(createFreshGame({cause: 'flare', seed: 731}))
    discoverSystem(state, 's-gr', 3, true)
    const moon = state.planets.find((planet) => planet.satellite !== undefined)!
    expect(moon).toBeDefined()
    expect(decodeSave(encodeSave(state))?.planets).toEqual(state.planets)
    const invalid = (parent: string) =>
      encodeSave({
        ...state,
        planets: state.planets.map((planet) =>
          planet.id === moon.id ? {...planet, satellite: {...moon.satellite!, parent}} : planet,
        ),
      })
    expect(decodeSave(invalid('absent'))).toBeNull()
    expect(decodeSave(invalid(moon.id))).toBeNull()
    const distant = state.planets.find((planet) => planet.system !== moon.system)!
    expect(decodeSave(invalid(distant.id))).toBeNull()
  })
  it('should retain companion-hosted planets and reject an unknown host', () => {
    const state = copyGame(createFreshGame({cause: 'flare', seed: 731}))
    const observed = generateStar('s-1', createRandom(731, 's-1'))
    state.stars.push({...observed, companions: observed.companions?.map((body) => ({...body}))})
    state.discoveries.push({level: 1, system: 's-1', visited: false})
    discoverSystem(state, 's-1', 3, true)
    const body = state.planets.find((planet) => planet.host === 'star:s-1:1')!
    expect(body).toBeDefined()
    expect(decodeSave(encodeSave(state))?.planets).toEqual(state.planets)
    const invalid = {
      ...state,
      planets: state.planets.map((planet) =>
        planet.id === body.id ? {...planet, host: 'star:absent:1'} : planet,
      ),
    }
    expect(decodeSave(encodeSave(invalid))).toBeNull()
  })
  it('should preserve small moons in version ten saves without regenerating their data', () => {
    const state = copyGame(createFreshGame({cause: 'flare', seed: 731}))
    discoverSystem(state, 's-gr', 3, true)
    const moon = state.planets.find((planet) => planet.satellite !== undefined)!
    const planets = state.planets.map((planet) =>
      planet.id === moon.id ? {...moon, formation: {...moon.formation!, radius: 0.01}} : planet,
    )
    expect(decodeSave(JSON.stringify({...state, generation: 10, planets}))?.planets).toEqual(
      planets,
    )
  })
  it.each([7, 8, 9, 10, 11, 12, 13, 14, 15, 16])(
    'should preserve version %i discoveries and belts without applying a new generation model',
    (generation) => {
      const state = createFreshGame({cause: 'flare', seed: 731})
      const restored = decodeSave(JSON.stringify({...state, generation}))!
      expect(restored.planets).toEqual(state.planets)
      expect(restored.stars).toEqual(state.stars)
      expect(restored.generation).toBe(17)
    },
  )
  it.each(['A', 'B', 'O'] as const)(
    'should preserve a known %s-type star on reload',
    (spectral) => {
      const state = createFreshGame({cause: 'flare', seed: 731})
      const stars = state.stars.map((star) => ({...star, spectral}))
      expect(decodeSave(encodeSave({...state, stars}))?.stars).toEqual(stars)
    },
  )
  it('should reject duplicated planet events or a missing rolled event instead of replaying it', () => {
    const {state, event} = explorationFixture()
    expect(decodeSave(encodeSave({...state, explorations: [event, event]}))).toBeNull()
    expect(decodeSave(encodeSave({...state, explorations: []}))).toBeNull()
    expect(decodeSave(encodeSave(state))).not.toBeNull()
  })

  it('should migrate operators, release spare builders and preserve ongoing work', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {
      ...initial,
      construction: {module: 'battery', progress: 4, required: 10},
      planets: initial.planets.map((planet) => ({
        ...planet,
        professions: {
          ...planet.professions,
          builder: 20,
        },
      })),
      population: initial.population + 5,
      professions: {...initial.professions, builder: 5},
      training: {amount: 3, progress: 1, required: 3, source: 'builder', target: 'worker'},
      workers: 20,
    }
    const restored = decodeSave(JSON.stringify({...state, orders: []}))!
    expect(restored).not.toBeNull()
    expect(restored.population).toBe(state.population)
    expect(restored.professions).not.toHaveProperty('builder')
    expect(restored.planets[0].population).toBe(state.planets[0].population)
    expect(restored.planets[0].professions).not.toHaveProperty('builder')
    expect(restored.planets[0].professions.worker).toBe(initial.planets[0].professions.worker)
    expect(restored.planets[0].buildings).toEqual(initial.planets[0].buildings)
    expect(restored).not.toHaveProperty('workers')
    expect(restored.construction).toEqual(state.construction)
    expect(restored.training).toMatchObject({
      amount: 3,
      progress: 1,
      source: 'population',
      target: 'worker',
    })
    expect(
      decodeSave(JSON.stringify({...state, training: {...state.training, target: 'builder'}}))
        ?.training,
    ).toBeNull()
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should retain recovery work and read older saves with no recovery devices or progress', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {...initial, modules: {...initial.modules, cloning: 1}, recoveryProgress: 0.8}
    expect(decodeSave(encodeSave(state))).toMatchObject({
      modules: {cloning: 1, fertility: 0},
      recoveryProgress: 0.8,
    })
    const old = JSON.parse(encodeSave(initial))
    delete old.recoveryProgress
    delete old.modules.cloning
    delete old.modules.fertility
    expect(decodeSave(JSON.stringify(old))).toMatchObject({
      modules: {cloning: 0, fertility: 0},
      recoveryProgress: 0,
    })
  })
  it('should discard obsolete victory progress and resume old completed games', () => {
    const state = createFreshGame({cause: 'flare', seed: 731})
    const old = {...JSON.parse(encodeSave(state)), phase: 'won', stableTurns: 8, survivalVersion: 4}
    const migrated = decodeSave(JSON.stringify(old))!
    expect(migrated.phase).toBe('journey')
    expect(migrated.planets).toEqual(state.planets)
    expect(migrated).not.toHaveProperty('stableTurns')
    expect(migrated).not.toHaveProperty('survivalVersion')
    expect(decodeSave(encodeSave(migrated))).toEqual(migrated)
  })
  it('should migrate generation three without refilling deposits or inventing a biosphere profile', () => {
    const initial = createFreshGame({cause: 'flare', seed: 731})
    const planets = initial.planets.map((planet) => ({
      ...planet,
      deposits: {...planet.deposits, food: 0, metal: 7},
      naturalFood: undefined,
    }))
    const restored = decodeSave(JSON.stringify({...initial, generation: 3, planets}))!
    expect(restored.generation).toBe(17)
    expect(restored.planets).toEqual(planets)
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should replace legacy facility training with active staff and discard training pauses', () => {
    const home = initial.planets[0]
    const farms = home.buildings.filter((building) => building.kind === 'farm')
    const legacy = {
      ...initial,
      pausedTasks: [`training:${farms[0].id}`, 'training:ship'],
      planets: initial.planets.map((planet) =>
        planet.id === home.id
          ? {
              ...planet,
              buildings: planet.buildings.map((building) =>
                building.kind === 'farm'
                  ? {
                      ...building,
                      enabled: building.id === farms[0].id,
                      staff: 4,
                      training: {amount: 6, progress: 0, required: 3, source: 'population'},
                    }
                  : building,
              ),
            }
          : planet,
      ),
      sharedPausedTasks: [`training:${farms[1].id}`, 'research:navigation'],
    }
    const restored = decodeSave(JSON.stringify(legacy))!
    expect(
      restored.planets[0].buildings.filter(({kind}) => kind === 'farm').map(({staff}) => staff),
    ).toEqual([10, 0])
    expect(restored.planets[0].buildings.find(({id}) => id === farms[0].id)).not.toHaveProperty(
      'training',
    )
    expect(restored.planets[0].population).toBe(home.population)
    expect(restored.pausedTasks).toEqual(['training:ship'])
    expect(restored.sharedPausedTasks).toEqual(['research:navigation'])
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it.each([1, STATE_VERSION])(
    'should retire the old construction building in version %s saves',
    (version) => {
      const state = createGame({cause: 'flare', seed: 731})
      const home = state.planets[0]
      const retired = {enabled: true, id: 'legacy-yard', kind: 'construction', level: 1, staff: 10}
      const saved = {
        ...state,
        planets: [
          {
            ...home,
            buildings: [...home.buildings, retired],
            constructionSpent: 1,
            professions: {...home.professions, worker: home.professions.worker + retired.staff},
          },
          ...state.planets.slice(1),
        ],
        version,
      }
      const restored = decodeSave(JSON.stringify(saved))!
      expect(restored.version).toBe(STATE_VERSION)
      expect(restored.planets[0]).toEqual({
        ...home,
        maxSpace:
          version === STATE_VERSION
            ? home.maxSpace
            : Math.max(home.space, developmentCapacity(home, restored.seed, true)),
      })
      expect(decodeSave(encodeSave(restored))).toEqual(restored)
    },
  )

  it('should preserve depleted resources and removed planets in a versioned generated world', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const progressed = {
      ...state,
      planets: state.planets.slice(0, -1).map((planet) => ({
        ...planet,
        deposits: {'energy-source': 0, food: 0, metal: 0, rare: 0},
      })),
    }
    expect(decodeSave(encodeSave(progressed))).toEqual(progressed)
    expect(decodeSave(JSON.stringify({...state, generation: 18}))).toBeNull()
  })
  it('should add generated neighbors to legacy worlds without replacing existing planet progress', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const legacy = {
      ...initial,
      generation: undefined,
      planets: initial.planets
        .filter((planet) => planet.id === 'home-world')
        .map((planet) => ({
          ...planet,
          formation: undefined,
          population: 91,
        })),
      stars: undefined,
    }
    const restored = decodeSave(JSON.stringify(legacy))!
    expect(restored.planets.find((planet) => planet.id === 'home-world')?.population).toBe(91)
    expect(restored.planets.filter((planet) => planet.system === 's-0').length).toBeGreaterThan(1)
    expect(restored.stars).toHaveLength(1)
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should restore the complete turn state while excluding unexecuted orders', () => {
    const initial = createGame({cause: 'flare', seed: 17})
    const result = queueOrder(initial, {amount: 8, target: 's-1', type: 'route'})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(decodeSave(encodeSave(result.state))).toEqual({...result.state, orders: []})
  })
  it('should reject malformed or unsupported data without throwing', () => {
    expect(decodeSave('{invalid')).toBeNull()
    expect(decodeSave('{}')).toBeNull()
    const initial = createGame({cause: 'flare', seed: 17})
    expect(decodeSave(JSON.stringify({...initial, energy: -1}))).toBeNull()
    expect(
      decodeSave(
        JSON.stringify({...initial, location: {kind: 'orbit', planet: 'missing', system: 's-1'}}),
      ),
    ).toBeNull()
  })
  it('should keep earlier saves playable when the mothership lifecycle field is absent', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const legacy: Record<string, unknown> = JSON.parse(encodeSave(state))
    delete legacy.mothership
    expect(decodeSave(JSON.stringify(legacy))?.mothership).toEqual({kind: 'ready'})
  })
  it('should migrate legacy facility counts to individually addressable buildings', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const legacy = {
      ...initial,
      planets: initial.planets.map((planet) => ({
        ...planet,
        buildings: undefined,
        facilities: {extractor: 1, farm: 1, generator: 6},
        nextBuilding: undefined,
      })),
    }
    const restored = decodeSave(JSON.stringify(legacy))
    expect(restored?.planets[0].buildings).toHaveLength(8)
    expect(
      restored?.planets[0].buildings.every((building) => building.enabled && building.level === 1),
    ).toBe(true)
    expect(restored?.planets[0].nextBuilding).toBe(9)
  })
  it('should reject duplicate installed building identities', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets[0]
    const duplicate = {
      ...state,
      planets: [
        {...home, buildings: [home.buildings[0], home.buildings[0]]},
        ...state.planets.slice(1),
      ],
    }
    expect(decodeSave(JSON.stringify(duplicate))).toBeNull()
  })
  it('should reject a construction counter that could reuse an installed building identity', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets[0]
    const invalid = {
      ...state,
      planets: [
        {
          ...home,
          buildings: [{enabled: true, id: 'home-world:build:10', kind: 'farm', level: 1}],
          nextBuilding: 9,
        },
        ...state.planets.slice(1),
      ],
    }
    expect(decodeSave(JSON.stringify(invalid))).toBeNull()
  })
  it('should merge legacy owned water into food once and redirect old gathering jobs', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const legacy = {
      ...state,
      cargo: {...state.cargo, food: 7, water: 9},
      crafts: state.crafts.map((craft) => ({
        ...craft,
        hold: {...craft.hold, food: 1, water: 3},
        job: 'water',
      })),
      planets: state.planets.map((planet) => ({
        ...planet,
        deposits: {...planet.deposits, food: 17, water: 19},
        warehouse: {...planet.warehouse, food: 11, water: 13},
      })),
    }
    const restored = decodeSave(JSON.stringify(legacy))!
    expect(restored.cargo.food).toBe(16)
    expect(restored.cargo).not.toHaveProperty('water')
    expect(restored.crafts[0].hold.food).toBe(4)
    expect(restored.crafts[0].job).toBe('food')
    expect(restored.planets[0].warehouse.food).toBe(24)
    expect(restored.planets[0].deposits.food).toBe(17)
    expect(restored.planets[0].deposits).not.toHaveProperty('water')
    expect(encodeSave(restored)).not.toContain('"water"')
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
  it('should persist partially analysed procedural systems without revealing or regenerating other systems', () => {
    const state = copyGame(createFreshGame({cause: 'flare', seed: 731}))
    discoverSystem(state, 's-a', 2)
    const restored = decodeSave(encodeSave(state))!
    expect(restored).toEqual(state)
    expect(restored.stars).toHaveLength(2)
    expect(restored.discoveries.find((entry) => entry.system === 's-a')).toEqual({
      level: 2,
      system: 's-a',
      visited: false,
    })
    expect(restored.planets.some((planet) => planet.system === 's-1')).toBe(false)
  })
  it('should preserve known data from generation one saves while migrating the discovery ledger', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const legacy = {...state, discoveries: undefined, generation: 1}
    const restored = decodeSave(JSON.stringify(legacy))!
    expect(restored.planets.filter((planet) => planet.belt === undefined)).toEqual(
      state.planets.filter((planet) => planet.belt === undefined),
    )
    expect(restored.planets).toEqual(expect.arrayContaining([...state.planets]))
    expect(restored.stars).toEqual(state.stars)
    expect(restored.generation).toBe(17)
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
})
