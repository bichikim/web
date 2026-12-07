/** @vitest-environment node */
import {expect, it} from 'vitest'
import {createReadyGame} from '../fixtures/departure'
import {BALANCE} from '../../balance'
import {EMPTY_RESOURCES, MODULES} from '../../catalog'
import {moduleSpace, totalPopulation} from '../../state'
import {executeOrder} from '../../orders'
import {SETTINGS} from '../../settings/current'
import {advanceTurn} from '../../turn'
import {deployedGame} from '../fixtures/crafts'
import type {GameState, ModuleId} from '../../types'

it('should require three free slots to install a warp drive', () => {
  const ready = deployedGame()
  const initial = {...SETTINGS.initial.mothership.modules, warp: 0}
  const modules = {
    ...initial,
    storage: BALANCE.moduleSectionSpace - moduleSpace({...ready, modules: initial}) - 3,
  }
  const order = {module: 'warp', type: 'module'} as const
  const state = {
    ...ready,
    cargo: {...EMPTY_RESOURCES, ...MODULES.warp.cost},
    modules,
    population: 20,
    sections: 1,
  }
  expect(executeOrder(state, order)).toMatchObject({ok: true})
  expect(
    executeOrder({...state, modules: {...modules, storage: modules.storage + 1}}, order),
  ).toMatchObject({ok: false, reason: 'capacity'})
})

it('should keep basic renewable survival playable for 500 turns without mandatory metal or consumable drain', () => {
  const ready = createReadyGame({cause: 'flare', seed: 731})
  let state: GameState = {
    ...ready,
    cargo: {...EMPTY_RESOURCES},
    crafts: [],
    garden: 24,
    homeDeadline: 0,
    location: {kind: 'orbit', planet: 'talassa', system: 's-1'},
    modules: {...ready.modules, hydroponics: 2, solar: 4},
    paused: (Object.keys(MODULES) as ModuleId[]).filter(
      (id) => !['solar', 'hydroponics', 'habitat'].includes(id),
    ),
    phase: 'journey',
    planets: ready.planets.map((planet) => ({
      ...planet,
      colony: false,
      population: 0,
      warehouse: {...EMPTY_RESOURCES},
    })),
  }
  state = {
    ...state,
    sections: Math.max(state.sections, Math.ceil(moduleSpace(state) / BALANCE.moduleSectionSpace)),
  }
  const first = state.turn
  expect(moduleSpace(state)).toBeLessThanOrEqual(state.sections * BALANCE.moduleSectionSpace)
  for (let turn = 0; turn < 500; turn += 1) {
    state = advanceTurn(state)
  }
  expect(state.turn).toBe(first + 500)
  expect(state.phase).toBe('journey')
  expect(totalPopulation(state)).toBe(60)
  expect(state.shortage).toBe(0)
  expect(state.cargo.metal).toBe(0)
  expect(state.cargo.consumables).toBe(0)
})
