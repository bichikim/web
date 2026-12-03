import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {copyGame} from '../state'
import {availableActions} from '../available-actions'
import {INITIAL_MODULES} from '../departure'
import {nearbySystem} from './fixtures/nearby'
import {stationId} from '../orbital-station'
const initial = createGame({cause: 'flare', seed: 731})
describe('availableActions', () => {
  it('should offer population transfer when selecting a ship in supply range', () => {
    const state = copyGame(initial)
    state.mothership = {kind: 'ready'}
    state.energy = 3
    state.hull = 100
    state.planets[0].warehouse = {
      alloy: 0,
      consumables: 0,
      'energy-source': 0,
      food: 0,
      metal: 0,
      rare: 0,
    }
    expect(availableActions(state, 'ship')).toContain('transfer')
    expect(
      availableActions(
        {...state, location: {kind: 'orbit', planet: 'star:s-1', system: 's-1'}},
        'ship',
      ),
    ).not.toContain('transfer')
  })
  it('should hide an analysis already reserved for the selected star', () => {
    const state = {
      ...initial,
      disabled: [],
      energy: 100,
      modules: {...INITIAL_MODULES, observatory: 1},
      mothership: {kind: 'ready' as const},
      population: 30,
      professions: {crew: 30, researcher: 0, worker: 0},
    }
    const target = nearbySystem(state)
    expect(availableActions(state, target)).toContain('analyze')
    expect(availableActions({...state, orders: [{target, type: 'analyze'}]}, target)).not.toContain(
      'analyze',
    )
  })
  it('should offer quantities below the former preset amounts when a single unit is usable', () => {
    const state = copyGame(initial)
    state.mothership = {kind: 'ready'}
    state.energy = 3
    state.modules = {...INITIAL_MODULES}
    state.hull = 100
    state.planets[0].warehouse = {
      alloy: 0,
      consumables: 0,
      'energy-source': 0,
      food: 0,
      metal: 3,
      rare: 0,
    }
    const options = availableActions(state, state.origin.planet)
    expect(options).toContain('transfer')
    expect(options).not.toContain('load')
  })
  it('should expose home actions but none on an unsettled planet before building a mothership', () => {
    const before = structuredClone(initial)
    expect(availableActions(initial, initial.origin.planet)).toEqual(
      expect.arrayContaining(['facility', 'manage-facility', 'research']),
    )
    expect(availableActions(initial, stationId(initial.origin.planet))).toContain('mothership')
    expect(availableActions(initial, initial.planets[1].id)).toEqual([])
    expect(availableActions(initial, 'star:s-1')).toEqual([])
    expect(initial).toEqual(before)
  })
  it('should check energy and all facility variants before hiding an action', () => {
    const state = copyGame(initial)
    state.energy = 0
    const none = availableActions(state, state.origin.planet)
    expect(none).not.toContain('mothership')
    expect(none).not.toContain('facility')
    expect(none).not.toContain('research')
    expect(none).not.toContain('workers')
    state.energy = 24
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    home.buildings[0].level = 3
    expect(availableActions(state, home.id)).toContain('manage-facility')
    home.buildings = []
    expect(availableActions({...state}, home.id)).not.toContain('manage-facility')
  })
  it('should check scanner equipment and warp range independently for an actual selected star', () => {
    const state = copyGame(initial)
    state.mothership = {kind: 'ready'}
    state.modules = {...INITIAL_MODULES, observatory: 1}
    state.energy = 100
    state.disabled = []
    state.population = 30
    state.professions = {crew: 30, researcher: 0, worker: 0}
    const near = nearbySystem(state)
    const nearby = availableActions(state, `star:${near}`)
    expect(nearby).toEqual(expect.arrayContaining(['analyze', 'route', 'warp']))
    expect(availableActions({...state, energy: 0}, near)).toContain('warp')
    expect(availableActions(state, 's-1')).not.toContain('warp')
    state.modules.observatory = 0
    expect(availableActions({...state}, near)).not.toContain('analyze')
    expect(availableActions({...state}, near)).not.toContain('route')
    state.modules.warp = 0
    expect(availableActions({...state}, near)).not.toContain('warp')
  })
})
