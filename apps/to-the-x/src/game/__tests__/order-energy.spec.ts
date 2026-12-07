/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {orderEnergy} from '../order-energy'
import {createGame} from '../create'
import {createReadyGame} from './fixtures/departure'
import {advanceOperations} from '../advance-operations'
import {copyGame, spendableEnergy} from '../state'
import {executeOrder} from '../orders'
import {BALANCE} from '../balance'
const initial = createGame({cause: 'flare', seed: 731})
const ready = createReadyGame({cause: 'flare', seed: 731})
describe('orderEnergy', () => {
  it('should report one construction rate without a separate startup charge', () => {
    const before = structuredClone(initial)
    expect(orderEnergy({...initial, energy: 0}, {type: 'mothership'})).toEqual({
      immediate: 0,
      perTurn: 4,
    })
    const result = executeOrder(initial, {type: 'mothership'}, 'preview')
    expect(result.ok && initial.energy - result.state.energy).toBe(
      orderEnergy(initial, {type: 'mothership'}).immediate,
    )
    expect(initial).toEqual(before)
  })
  it('should reserve the first work turn and charge it exactly once when construction progresses', () => {
    expect(executeOrder({...initial, energy: 3}, {type: 'mothership'}, 'preview').ok).toBe(false)
    const result = executeOrder({...initial, energy: 4}, {type: 'mothership'}, 'preview')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.state.energy).toBe(4)
    expect(spendableEnergy(result.state)).toBe(0)
    const state = copyGame(result.state)
    advanceOperations(state)
    expect(state.energy).toBe(0)
    expect(state.mothership).toMatchObject({kind: 'building', progress: 20})
  })
  it('should distinguish recurring navigation, warp startup and free orders', () => {
    expect(orderEnergy(ready, {amount: 8, target: 's-1', type: 'route'})).toEqual({
      immediate: 0,
      perTurn: 8,
    })
    expect(orderEnergy(ready, {amount: 4, planet: 'talassa', type: 'move'})).toEqual({
      immediate: 0,
      perTurn: 4,
    })
    expect(orderEnergy(ready, {force: false, target: 's-1', type: 'warp'})).toEqual({
      immediate: BALANCE.warpStartEnergy,
      perTurn: 0,
    })
  })
  it('should count only dispatchable craft for possible-only orders', () => {
    const order = {
      crafts: ['scout-1', 'miner-1'],
      job: 'survey' as const,
      partial: true,
      planet: 'talassa',
      sustainable: true,
      type: 'send' as const,
    }
    expect(orderEnergy(ready, order)).toEqual({immediate: 2, perTurn: 0})
    expect(orderEnergy(ready, {...order, partial: false})).toEqual({immediate: 4, perTurn: 0})
  })
  it('should match facility management and research charging rules', () => {
    expect(
      orderEnergy(initial, {
        action: 'demolish',
        building: 'building',
        planet: initial.origin.planet,
        type: 'manage-facility',
      }),
    ).toEqual({immediate: 4, perTurn: 0})
    expect(orderEnergy(initial, {research: 'navigation', type: 'research'})).toEqual({
      immediate: 2,
      perTurn: 0,
    })
  })
})
