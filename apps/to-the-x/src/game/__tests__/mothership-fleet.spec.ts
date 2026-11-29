import {describe, expect, it} from 'vitest'
import {deployedGame} from './fixtures/crafts'
import {captureMothership, mothershipFleet, selectMothership} from '../mothership-fleet'
describe('mothership fleet contexts', () => {
  it('should select another ship without duplicating or changing world data and restore the reference ship', () => {
    const primary = deployedGame()
    const secondary = {
      ...captureMothership(primary),
      crafts: [],
      energy: 7,
      population: 21,
      shipId: 'mothership-2',
      shipName: '모함 아크 2',
    }
    const state = {
      ...primary,
      fleet: [secondary, {...secondary, shipId: 'mothership-3', shipName: '모함 아크 3'}],
    }
    const selected = selectMothership(state, secondary.shipId)!
    expect(selected.energy).toBe(7)
    expect(selected.population).toBe(21)
    expect(selected.planets).toBe(state.planets)
    expect(
      mothershipFleet(selected)
        .map((ship) => ship.shipId)
        .sort(),
    ).toEqual(['mothership', 'mothership-2', 'mothership-3'])
    expect(selectMothership(selectMothership(selected, 'mothership-3')!, 'mothership')).toEqual(
      state,
    )
    expect(selectMothership(state, 'missing')).toBeNull()
  })
})
