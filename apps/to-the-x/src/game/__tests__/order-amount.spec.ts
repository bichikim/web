/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {maxOrderAmount} from '../order-amount'
import {createReadyGame} from './fixtures/departure'
const initial = createGame({cause: 'flare', seed: 731})
const ready = createReadyGame({cause: 'flare', seed: 731})
describe('maxOrderAmount', () => {
  it('should find a settlement range above the habitat-adjusted minimum rather than rejecting it at twenty', () => {
    const state = {
      ...ready,
      location: {kind: 'orbit' as const, planet: 'talassa', system: 's-1' as const},
      planets: ready.planets.map((planet) =>
        planet.id === 'talassa' ? {...planet, surveyed: true} : planet,
      ),
    }
    expect(maxOrderAmount(state, {planet: 'talassa', population: 30, type: 'settle'})).toBe(31)
  })
  it('should use actual stock and capacity rather than the input ceiling without changing the state', () => {
    const state = {
      ...ready,
      planets: ready.planets.map((planet) => ({
        ...planet,
        warehouse: {...planet.warehouse, metal: 3},
      })),
    }
    const before = structuredClone(state)
    expect(
      maxOrderAmount(state, {
        amount: 1,
        direction: 'to-ship',
        planet: state.origin.planet,
        resource: 'metal',
        type: 'transfer',
      }),
    ).toBe(3)
    expect(state).toEqual(before)
  })
  it('should reflect the energy available for recurring route work', () => {
    expect(maxOrderAmount({...ready, energy: 9}, {amount: 1, target: 's-1', type: 'route'})).toBe(9)
  })
  it('should report no valid quantity for an unavailable or non-numeric command', () => {
    expect(
      maxOrderAmount(initial, {
        amount: 1,
        direction: 'to-ship',
        planet: initial.origin.planet,
        resource: 'metal',
        type: 'transfer',
      }),
    ).toBe(0)
    expect(maxOrderAmount(initial, {type: 'mothership'})).toBe(0)
  })
})
