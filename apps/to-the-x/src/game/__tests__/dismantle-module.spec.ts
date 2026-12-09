/** @vitest-environment node */
import {expect, it} from 'vitest'
import {createReadyGame} from './fixtures/departure'
import {executeOrder} from '../orders'
import {moduleSpace} from '../state'
const initial = createReadyGame({cause: 'flare', seed: 731})

it('should sacrifice an installed module and release its space without refunding resources', () => {
  const result = executeOrder(initial, {module: 'academy', type: 'dismantle-module'})
  expect(result.ok).toBe(true)
  if (result.ok) {
    expect(result.state.modules.academy).toBe(0)
    expect(moduleSpace(result.state)).toBeLessThan(moduleSpace(initial))
    expect(result.state.cargo).toEqual(initial.cargo)
    expect(initial.modules.academy).toBe(1)
  }
})
it('should reject removing housing or hangars that still contain people or craft', () => {
  expect(
    executeOrder({...initial, population: 100}, {module: 'habitat', type: 'dismantle-module'}),
  ).toEqual({ok: false, reason: 'capacity'})
  expect(executeOrder(initial, {module: 'hangar', type: 'dismantle-module'})).toEqual({
    ok: false,
    reason: 'capacity',
  })
})
it('should keep a shipyard and a hangar berth in place for a craft under construction', () => {
  const state = {
    ...initial,
    construction: {module: 'scout' as const, progress: 1, required: 10},
    crafts: [],
    modules: {...initial.modules, shipyard: 1},
  }
  expect(executeOrder(state, {module: 'hangar', type: 'dismantle-module'})).toEqual({
    ok: false,
    reason: 'capacity',
  })
  expect(executeOrder(state, {module: 'shipyard', type: 'dismantle-module'})).toEqual({
    ok: false,
    reason: 'busy',
  })
})
it('should remove the last module contents and defenses immediately', () => {
  const result = executeOrder(
    {...initial, shields: 10},
    {module: 'shield', type: 'dismantle-module'},
  )
  expect(result.ok && result.state.shields).toBe(0)
  const planted = {...initial, garden: 12, modules: {...initial.modules, hydroponics: 1}}
  const cleared = executeOrder(planted, {module: 'hydroponics', type: 'dismantle-module'})
  expect(cleared.ok && cleared.state.garden).toBe(0)
})
