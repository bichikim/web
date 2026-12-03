/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceTurn} from '../../turn'
import {createSettlement} from '../fixtures/settlement'
import {copyGame, totalPopulation} from '../../state'

const suppliedOutposts = () => {
  const state = copyGame(createSettlement(300))
  const base = state.planets.find((planet) => planet.id === 'talassa')!
  const others = ['verna', 'cinder'].map((id, index) => ({
    ...structuredClone(base),
    buildings: base.buildings.map((building) => ({...building, id: `${id}:${building.id}`})),
    habitat: 0.8,
    id,
    x: base.x + (index + 1) * 40,
  }))
  state.planets = [
    ...state.planets.filter((planet) => !others.some((other) => other.id === planet.id)),
    ...others,
  ]
  state.planets.find((planet) => planet.id === base.id)!.habitat = 0.8
  return state
}
describe('outpost survival', () => {
  it('should keep growing outposts playable regardless of their count classification', () => {
    let state = {...suppliedOutposts(), birthPolicy: 'grow' as const}
    for (let turn = 0; turn < 8; turn += 1) {
      state = copyGame(advanceTurn(state)) as typeof state
    }
    expect(totalPopulation(state)).toBeGreaterThanOrEqual(100)
    expect(state.phase).toBe('journey')
  })
  it('should keep living outposts playable when they are separated', () => {
    const state = suppliedOutposts()
    const disconnected = {
      ...state,
      birthPolicy: 'grow' as const,
      planets: state.planets.map((planet) =>
        planet.id === 'verna' ? {...planet, x: planet.x + 1000} : planet,
      ),
    }
    expect(advanceTurn(disconnected).phase).toBe('journey')
  })
})
