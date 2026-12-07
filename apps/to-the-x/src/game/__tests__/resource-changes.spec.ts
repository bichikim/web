import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {copyGame} from '../state'
import {resourceChanges} from '../resource-changes'
import {colonyOutput} from '../facilities'
import {executeOrder} from '../orders'

const initial = createGame({cause: 'flare', seed: 731})
describe('resourceChanges', () => {
  it('should forecast the next turn stock change from actual colony production and consumption', () => {
    const before = copyGame(initial)
    const output = colonyOutput(initial.planets[0])
    const changes = resourceChanges(initial)
    expect(changes.food).toBe(output.food - output.demand)
    expect(changes.metal).toBe((output.produced.metal ?? 0) - (output.consumed.metal ?? 0))
    expect(changes.population).toBe(0)
    expect(initial).toEqual(before)
  })
  it('should use reserved facilities and reflect an upcoming loss of the home stock', () => {
    const before = resourceChanges(initial)
    const result = executeOrder(initial, {
      action: 'disable',
      building: initial.planets[0].buildings.find((building) => building.kind === 'farm')!.id,
      planet: initial.origin.planet,
      type: 'manage-facility',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(resourceChanges(result.state).food).toBeLessThan(before.food)
    }
    const last = {...initial, turn: initial.homeDeadline}
    expect(resourceChanges(last).metal).toBe(-initial.planets[0].warehouse.metal)
    expect(resourceChanges(last).population).toBe(-initial.planets[0].population)
  })
})
