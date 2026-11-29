/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceTurn, createGame, decodeSave, encodeSave, planOrder} from '../engine'
const initial = createGame({cause: 'flare', seed: 731})
describe('engine', () => {
  it('should reject malformed commands without throwing or changing the simulation', () => {
    const before = structuredClone(initial)
    expect(
      planOrder(initial, {
        amount: -10,
        direction: 'to-ship',
        planet: initial.origin.planet,
        resource: 'metal',
        type: 'transfer',
      }).ok,
    ).toBe(false)
    expect(
      planOrder(initial, {facility: 'unknown', planet: initial.origin.planet, type: 'facility'}).ok,
    ).toBe(false)
    expect(planOrder(initial, {force: 'yes', target: 's-1', type: 'warp'}).ok).toBe(false)
    expect(initial).toEqual(before)
  })
  it('should replay identical commands deterministically and resume from the same saved snapshot', () => {
    const planned = planOrder(initial, {type: 'mothership'})
    expect(planned.ok).toBe(true)
    if (!planned.ok) {
      return
    }
    const first = advanceTurn(planned.state)
    expect(advanceTurn(planned.state)).toEqual(first)
    expect(advanceTurn(decodeSave(encodeSave(first))!)).toEqual(advanceTurn(first))
  })
})
