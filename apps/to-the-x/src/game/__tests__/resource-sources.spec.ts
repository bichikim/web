import {BALANCE} from '../balance'
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {availablePopulation, availableResource, copyGame} from '../state'
import {resourceSources} from '../resource-sources'
import {createCraft} from '../crafts'
const initial = createGame({cause: 'flare', seed: 731})
describe('resourceSources', () => {
  it('should include an operating onboard food producer even before it has stored food', () => {
    const state = copyGame(initial)
    state.mothership = {kind: 'ready'}
    state.cargo.food = 0
    state.modules.hydroponics = 1
    state.disabled = []
    state.hull = 100
    state.garden = 12
    state.population = 20
    state.professions = {crew: 0, researcher: 0, worker: 20}
    expect(resourceSources(state, 'food')).toContainEqual(
      expect.objectContaining({
        amount: 0,
        available: true,
        id: 'mothership',
        production: 2,
      }),
    )
    state.damaged = ['hydroponics']
    expect(resourceSources(state, 'food').some((source) => source.id === 'mothership')).toBe(false)
  })
  it('should list a disconnected base without including its stock or population in usable totals', () => {
    const state = copyGame(initial)
    const remote = state.planets[1]
    remote.system = 's-1'
    remote.colony = true
    remote.population = 12
    remote.warehouse.metal = 77
    const sources = resourceSources(state, 'metal')
    expect(sources).toContainEqual(
      expect.objectContaining({amount: 77, available: false, id: remote.id}),
    )
    expect(availableResource(state, 'metal')).toBe(initial.planets[0].warehouse.metal)
    expect(availablePopulation(state)).toBe(initial.planets[0].population)
    expect(resourceSources(state, 'population')).toContainEqual(
      expect.objectContaining({amount: 12, available: false, id: remote.id}),
    )
  })
  it('should follow the installed transport range instead of making every base in a system usable', () => {
    const state = copyGame(initial)
    const remote = state.planets[1]
    remote.colony = true
    remote.x = state.planets[0].x + 1000
    remote.y = state.planets[0].y
    remote.warehouse.metal = 77
    expect(
      resourceSources(state, 'metal').find((source) => source.id === remote.id)?.available,
    ).toBe(false)
    state.upgrades = ['logistics']
    expect(
      resourceSources(state, 'metal').find((source) => source.id === remote.id)?.available,
    ).toBe(true)
    expect(availableResource(state, 'metal')).toBe(initial.planets[0].warehouse.metal + 77)
  })
  it('should list only actual extraction and owned supplies rather than every known deposit', () => {
    const state = copyGame(initial)
    const planet = state.planets[1]
    expect(resourceSources(state, 'metal').some((source) => source.id === planet.id)).toBe(false)
    state.crafts = [
      {
        ...createCraft('miner', '채집선', 'miner'),
        job: 'metal',
        planet: planet.id,
        status: 'working',
      },
    ]
    expect(resourceSources(state, 'metal')).toContainEqual(
      expect.objectContaining({
        id: planet.id,
        production: Math.min(Math.floor(8 / BALANCE.energyPerResource), planet.deposits.metal),
      }),
    )
    state.cargo.consumables = 0
    for (const base of state.planets) {
      base.warehouse.consumables = 0
    }
    expect(resourceSources(state, 'metal').some((source) => source.id === planet.id)).toBe(false)
  })
})
