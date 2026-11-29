import {describe, expect, it} from 'vitest'
import {deployedGame} from './fixtures/crafts'
import {captureMothership, selectMothership} from '../mothership-fleet'
import {connectedMotherships} from '../connected-motherships'
import {availablePopulation, availableResource, copyGame, spendResources} from '../state'
describe('connectedMotherships', () => {
  it('should share cargo between motherships holding at the same star without a planetary base', () => {
    const primary = deployedGame()
    const location = {
      kind: 'orbit' as const,
      planet: `star:${primary.origin.system}`,
      system: primary.origin.system,
    }
    const other = {
      ...captureMothership(primary),
      cargo: {...primary.cargo, metal: 5},
      crafts: [],
      location,
      shipId: 'second',
      shipName: '모함 아크 2',
    }
    const state = {...primary, fleet: [other], location}
    expect(connectedMotherships(state).map((ship) => ship.shipId)).toEqual(['second'])
    expect(availableResource(state, 'metal')).toBe(
      availableResource({...state, fleet: []}, 'metal') + 5,
    )
  })
  it('should share nearby stocks once and keep distant or warping ships unavailable', () => {
    const primary = deployedGame()
    const nearby = {
      ...captureMothership(primary),
      cargo: {...primary.cargo, metal: 5},
      crafts: [],
      population: 30,
      shipId: 'second',
      shipName: '모함 아크 2',
    }
    const far = {
      ...nearby,
      cargo: {...primary.cargo, metal: 9},
      location: {kind: 'orbit' as const, planet: 'other', system: primary.candidate},
      shipId: 'third',
    }
    const state = {...primary, fleet: [nearby, far]}
    expect(connectedMotherships(state).map((ship) => ship.shipId)).toEqual(['second'])
    expect(availableResource(state, 'metal')).toBe(availableResource(primary, 'metal') + 5)
    expect(availablePopulation(state)).toBe(availablePopulation(primary) + 30)
    const draft = copyGame(state)
    const amount = availableResource(primary, 'metal') + 3
    expect(spendResources(draft, {metal: amount})).toBe(true)
    expect(selectMothership(draft, 'second')!.cargo.metal).toBe(0)
    expect(selectMothership(draft, 'third')!.cargo.metal).toBe(9)
    expect(availableResource(draft, 'metal')).toBe(2)
  })
})
