import {createBuildings} from '../facilities'
/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame as createGame} from './fixtures/departure'
import {advanceEconomy} from '../economy'
import {copyGame} from '../state'
describe('advanceEconomy', () => {
  it.each(['cloning', 'fertility'] as const)(
    'should recover a living population below its minimum with %s and real input costs',
    (module) => {
      const state = copyGame(createGame({cause: 'flare', seed: 731}))
      state.population = 24
      state.professions = {crew: 19, researcher: 0, worker: 5}
      state.modules[module] = 1
      state.cargo.food = 100
      state.cargo.consumables = 20
      advanceEconomy(state)
      expect(state.population + state.children).toBeGreaterThan(24)
      expect(state.children).toBeGreaterThan(0)
      expect(state.professions.worker).toBeLessThanOrEqual(5)
      expect(state.cargo.consumables).toBeLessThan(20)
      expect(state.cargo.food).toBeLessThan(100)
    },
  )
  it('should never create people from an extinct population or without recovery inputs', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.population = 0
    state.children = 0
    state.professions = {crew: 0, researcher: 0, worker: 0}
    state.modules.cloning = 1
    const stock = state.cargo.consumables
    advanceEconomy(state)
    expect(state.population + state.children).toBe(0)
    expect(state.cargo.consumables).toBe(stock)
    state.population = 24
    state.professions.worker = 5
    state.cargo.consumables = 0
    state.location = {kind: 'orbit', planet: 'talassa', system: 's-1'}
    advanceEconomy(state)
    expect(state.children).toBe(0)
    expect(state.population).toBeLessThan(24)
  })
  it('should preserve fractional recovery work without fractional children or exceeding housing', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.population = 60
    state.professions = {crew: 59, researcher: 0, worker: 1}
    state.modules.cloning = 1
    state.cargo.food = 100
    state.cargo.consumables = 20
    advanceEconomy(state)
    expect(state.children).toBe(0)
    expect(state.recoveryProgress).toBeGreaterThan(0)
    advanceEconomy(state)
    expect(state.children).toBe(1)
    state.population = 120
    state.children = 0
    const stock = state.cargo.consumables
    advanceEconomy(state)
    expect(state.children).toBe(0)
    expect(state.cargo.consumables).toBe(stock)
  })
  it('should consume food once per turn and run food production without a second living resource', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = copyGame({
      ...initial,
      cargo: {...initial.cargo, food: 10},
      location: {from: 's-0', kind: 'warp', remaining: 2, surveyed: true, to: 's-1'},
      modules: {...initial.modules, hydroponics: 0, recycler: 0},
      population: 60,
    })
    advanceEconomy(state)
    expect(state.cargo.food).toBe(8)
    expect(state.shortage).toBe(0)
    state.modules.hydroponics = 1
    state.modules.recycler = 1
    state.garden = 12
    advanceEconomy(state)
    expect(state.cargo.food).toBe(8)
    expect(state.sources.food).toBe(1)
    expect(state.shortage).toBe(0)
  })
  it('should charge energy sources once and include all assigned residents in one food demand', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const home = initial.planets[0]
    const state = copyGame({
      ...initial,
      mothership: {kind: 'unbuilt' as const},
      planets: [
        {
          ...home,
          buildings: createBuildings(home.id, {generator: 2}),
          colony: true,
          deposits: {...home.deposits, 'energy-source': 1},
          population: 60,
          warehouse: {...home.warehouse, 'energy-source': 10, food: 20},
        },
      ],
    })
    advanceEconomy(state)
    expect(state.planets[0].deposits['energy-source']).toBe(0)
    expect(state.planets[0].warehouse['energy-source']).toBe(9)
    expect(state.planets[0].warehouse.food).toBe(18)
  })
  it('should keep each new biosphere within its own capacity and not restore depleted stock', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const home = state.planets[0]
    home.colony = false
    state.turn = state.homeDeadline + 1
    home.naturalFood = {capacity: 800, minimum: 80}
    home.deposits.food = 799
    home.regeneration = 20
    advanceEconomy(state)
    expect(state.planets[0].deposits.food).toBe(800)
    state.planets[0].deposits.food = 0
    advanceEconomy(state)
    expect(state.planets[0].deposits.food).toBe(0)
  })
})
