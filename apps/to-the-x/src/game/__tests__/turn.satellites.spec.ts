/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceTurn} from '../turn'
import {planOrder} from '../engine'
import {discoverSystem} from '../discovery'
import {copyGame} from '../state'
import {decodeSave, encodeSave} from '../save'
import {maxOrderAmount} from '../order-amount'
import type {Order} from '../types'
import {createReadyGame} from './fixtures/departure'
import {journeyCommand} from './integration/journey-commands'

describe('advanceTurn satellite expeditions', () => {
  it('should survey a generated moon, return mined resources and navigate into its orbit', () => {
    let state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
    discoverSystem(state, 's-gr', 3, true)
    const moon = state.planets.find(
      (planet) => planet.system === 's-gr' && planet.satellite !== undefined,
    )!
    expect(moon).toBeDefined()
    // This scenario begins at the parent orbit; interstellar travel is covered separately.
    state.location = {kind: 'orbit', planet: moon.satellite!.parent, system: moon.system}
    state.phase = 'journey'
    const order = (value: Order) => {
      journeyCommand(state, value)
      const result = planOrder(state, value)
      expect(result.ok, JSON.stringify(value)).toBe(true)
      if (!result.ok) {
        throw new Error(result.reason)
      }
      state = copyGame(result.state)
    }
    const until = (done: () => boolean) => {
      for (let turns = 0; !done() && turns < 30; turns += 1) {
        state = copyGame(advanceTurn(state))
      }
      expect(done()).toBe(true)
      expect(state.phase).not.toBe('lost')
    }
    order({
      crafts: ['scout-1'],
      job: 'survey',
      partial: false,
      planet: moon.id,
      sustainable: true,
      type: 'send',
    })
    state = copyGame(advanceTurn(state))
    until(() => state.crafts.find((craft) => craft.id === 'scout-1')!.status === 'docked')
    const surveyed = state.planets.find((planet) => planet.id === moon.id)!
    expect(surveyed.surveyed).toBe(true)
    expect(surveyed.explorationRoll).toBeDefined()
    const metal = state.cargo.metal
    const deposit = surveyed.deposits.metal
    order({
      allocation: 8,
      crafts: ['miner-1'],
      job: 'metal',
      partial: false,
      planet: moon.id,
      sustainable: true,
      type: 'send',
    })
    state = copyGame(advanceTurn(state))
    until(() => state.crafts.find((craft) => craft.id === 'miner-1')!.status === 'docked')
    expect(state.cargo.metal).toBeGreaterThan(metal)
    expect(state.planets.find((planet) => planet.id === moon.id)!.deposits.metal).toBeLessThan(
      deposit,
    )
    const move = {amount: 10, planet: moon.id, type: 'move'} as const
    order({...move, amount: Math.min(move.amount, maxOrderAmount(state, move))})
    state = copyGame(advanceTurn(state))
    until(() => state.location.kind === 'orbit')
    expect(state.location).toEqual({kind: 'orbit', planet: moon.id, system: moon.system})
    expect(decodeSave(encodeSave(state))?.location).toEqual(state.location)
  })
})
