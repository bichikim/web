/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame as createGame} from './fixtures/departure'
import {nearbySystem} from './fixtures/nearby'
import {BALANCE} from '../balance'
import {executeOrder, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {prepareEnergy} from '../prepare-energy'
import {orderEnergy} from '../order-energy'
const initial = createGame({cause: 'flare', seed: 731})
describe('warp launch', () => {
  it('should arrive in one turn beyond the old single-turn range after paying the full cost up front', () => {
    const target = nearbySystem(initial, initial.origin.system, 10)
    const state = {
      ...initial,
      energy: BALANCE.warpStartEnergy,
      routes: [{from: initial.origin.system, progress: 20, required: 20, to: target}],
    }
    const order = {force: false, target, type: 'warp'} as const
    expect(orderEnergy(state, order)).toEqual({immediate: BALANCE.warpStartEnergy, perTurn: 0})
    const launch = executeOrder(state, order)
    expect(launch.ok && launch.state.energy).toBe(0)
    const planned = queueOrder(state, order)
    expect(planned.ok && advanceTurn(planned.state).location).toMatchObject({
      kind: 'orbit',
      system: target,
    })
  })
  it('should bank energy with a battery and require full charge for both launch modes', () => {
    const target = nearbySystem(initial)
    const state = {
      ...initial,
      crafts: [],
      energy: 0,
      modules: {
        ...initial.modules,
        academy: 0,
        battery: 0,
        exploration: 0,
        habitat: 0,
        hangar: 0,
        observatory: 0,
        shield: 0,
        solar: 0,
        storage: 0,
      },
    }
    const reactorOnly = prepareEnergy(state)
    expect(prepareEnergy(reactorOnly).energy).toBe(reactorOnly.energy)
    for (const force of [false, true]) {
      expect(
        executeOrder(
          {
            ...reactorOnly,
            routes: [{from: initial.origin.system, progress: 20, required: 20, to: target}],
          },
          {force, target, type: 'warp'},
        ),
      ).toEqual({ok: false, reason: 'no-energy'})
    }
    let charged = {...reactorOnly, modules: {...reactorOnly.modules, battery: 1}}
    for (let turn = 0; turn < 3; turn += 1) {
      charged = advanceTurn(charged)
    }
    expect(charged.energy).toBeGreaterThanOrEqual(BALANCE.warpStartEnergy)
    expect(executeOrder(charged, {force: true, target, type: 'warp'}).ok).toBe(true)
  })
})
