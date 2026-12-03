import {createBuildings} from '../../facilities'
import {installedProfessions} from '../../facility-workforce'
import {generateSystem} from '../../generation/universe'
import {INITIAL_MODULES} from '../../departure'
import {createCraft} from '../../crafts'
const FIXTURE_ATTEMPTS = 1000
const MINIMUM_PLANETS = 3
const CARGO = {alloy: 24, consumables: 20, 'energy-source': 30, food: 60, metal: 45, rare: 4}
const fixtureSystem = (seed: number, system: string) => {
  for (let offset = 0; offset < FIXTURE_ATTEMPTS; offset += 1) {
    const generated = generateSystem(seed + offset, system)
    const planets = generated.planets.filter((planet) => planet.satellite === undefined)
    if (planets.filter((planet) => planet.belt === undefined).length >= MINIMUM_PLANETS) {
      return {...generated, planets}
    }
  }
  throw new Error('Expected a multi-planet test fixture')
}
const JOURNEY_PLANETS: Readonly<Record<string, Partial<Planet>>> = {
  cinder: {x: 210, y: 330},
  talassa: {
    deposits: {'energy-source': 60, food: 110, metal: 150, rare: 8},
    habitat: 0.78,
    maxSpace: 9,
    regeneration: 8,
    space: 5,
    x: 330,
    y: 200,
    years: 2400,
  },
  verna: {habitat: 0.74, regeneration: 12, x: 470, y: 260},
}
import {createGame, type CreateGameOptions} from '../../create'
import {executeOrder} from '../../orders'
import {advanceTurn} from '../../turn'
import type {GameState, Order, Planet} from '../../types'
export const createReadyGame = (options: CreateGameOptions) => {
  const initial = createGame(options)
  const systems = ['s-0', 's-1', 's-2', 's-3'].map((id) => fixtureSystem(options.seed, id))
  const aliases = [
    ['home-inner', 'home-world'],
    ['cinder', 'talassa', 'verna'],
    ['lyra-inner', 'eden', 'orta'],
    ['relic'],
  ]
  const home = initial.planets.find((planet) => planet.id === initial.origin.planet)!
  const planets = systems.flatMap((system, systemIndex) =>
    system.planets.map((planet, index): Planet => {
      const id = aliases[systemIndex][index] ?? planet.id
      if (id === 'home-world') {
        const buildings = createBuildings(id, {
          farm: 2,
          generator: 6,
          laboratory: 1,
          shipyard: 1,
        })
        return {
          ...home,
          buildings,
          habitat: 1,
          id,
          maxSpace: 14,
          population: 160,
          professions: {...installedProfessions(buildings), crew: 30, researcher: 5},
          regeneration: 6,
          sources: {...home.sources, 'energy-source': 0},
          space: 14,
          system: 's-0',
        }
      }
      return {
        ...planet,
        drones: id === 'relic' ? 'sleeping' : 'none',
        id,
        naturalFood: undefined,
        ...JOURNEY_PLANETS[id],
      }
    }),
  )
  let state: GameState = {
    ...initial,
    candidate: 's-2',
    discoveries: systems.map((system) => ({
      level: 3,
      system: system.star.system,
      visited: system.star.system === 's-0',
    })),
    galaxy: 'legacy',
    location: {kind: 'orbit', planet: 'home-world', system: 's-0'},
    origin: {planet: 'home-world', system: 's-0'},
    planets: [
      ...planets.filter((planet) => ['home-world', 'talassa', 'eden', 'relic'].includes(planet.id)),
      ...planets.filter(
        (planet) => !['home-world', 'talassa', 'eden', 'relic'].includes(planet.id),
      ),
    ],
    routes: [
      {from: 's-0', progress: 0, required: 20, to: 's-1'},
      {from: 's-1', progress: 0, required: 28, to: 's-2'},
      {from: 's-0', progress: 0, required: 40, to: 's-2'},
      {from: 's-1', progress: 0, required: 24, to: 's-3'},
    ],
    stars: systems.map((system) => system.star),
  }
  const apply = (order: Order) => {
    const result = executeOrder(state, order)
    if (!result.ok) {
      throw new Error(result.reason)
    }
    ;({state} = result)
  }
  apply({type: 'mothership'})
  state = advanceTurn(advanceTurn(state))
  state = {
    ...state,
    crafts: [
      createCraft('scout-1', '탐사선 01', 'scout'),
      createCraft('miner-1', '채집선 01', 'miner'),
    ],
    modules: {
      ...INITIAL_MODULES,
      academy: 1,
      exploration: 1,
      habitat: 1,
      hangar: 1,
      observatory: 1,
      shield: 1,
      solar: 1,
      storage: 1,
    },
  }
  apply({
    amount: 60,
    direction: 'to-ship',
    planet: state.origin.planet,
    resource: 'population',
    type: 'transfer',
  })
  for (const resource of ['metal', 'alloy', 'consumables', 'food', 'energy-source'] as const) {
    apply({
      amount: CARGO[resource],
      direction: 'to-ship',
      planet: state.origin.planet,
      resource,
      type: 'transfer',
    })
  }
  const ready = advanceTurn(state)
  return {...ready, cargo: {...ready.cargo, rare: 4}}
}
