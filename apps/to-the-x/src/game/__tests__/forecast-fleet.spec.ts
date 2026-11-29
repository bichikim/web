import {describe, expect, it} from 'vitest'
import {deployedGame} from './fixtures/crafts'
import {captureMothership} from '../mothership-fleet'
import {forecastFleet} from '../forecast-fleet'
const fleet = () => {
  const base = deployedGame()
  const state = {
    ...base,
    cargo: {...base.cargo, food: 10000},
    crafts: [],
    energy: 156,
    generated: 160,
    modules: {...base.modules, solar: 4},
    planets: base.planets.map((planet) => ({...planet, colony: false, population: 0})),
    population: 40,
    professions: {crew: 10, researcher: 0, worker: 0},
    upkeep: 4,
  }
  return {
    ...state,
    fleet: [2, 3].map((index) => ({
      ...captureMothership(state),
      shipId: `mothership-${index}`,
      shipName: `모함 아크 ${index}`,
    })),
  }
}
describe('forecastFleet', () => {
  it('should count three inhabited ships as a survival basis without requiring a colony', () => {
    expect(forecastFleet(fleet())).toEqual({eligible: 3, limited: true, turns: 100})
  })
  it('should reject three empty hulls and predict food shortages from actual ship consumption', () => {
    const state = fleet()
    expect(
      forecastFleet({...state, fleet: state.fleet.map((ship) => ({...ship, population: 0}))})
        .eligible,
    ).toBe(0)
    const hungry = {
      ...state,
      cargo: {...state.cargo, food: 0},
      fleet: state.fleet.map((ship) => ({...ship, cargo: {...ship.cargo, food: 0}})),
    }
    expect(forecastFleet(hungry).turns).toBe(0)
  })
})

describe('onboard fleet food production', () => {
  it('should survive from actual onboard cultivation and fail when that production is disabled', () => {
    const original = fleet()
    const provision = (ship: import('../types').MothershipState) => ({
      ...ship,
      cargo: {...ship.cargo, food: 0},
      garden: 24,
      modules: {...ship.modules, hydroponics: 2},
      professions: {crew: 10, researcher: 0, worker: 20},
    })
    const state = {
      ...original,
      ...provision(original),
      fleet: original.fleet.map((ship) => ({
        ...provision(ship),
        shipId: ship.shipId,
        shipName: ship.shipName,
      })),
    }
    expect(forecastFleet(state).turns).toBe(100)
    expect(
      forecastFleet({
        ...state,
        fleet: state.fleet.map((ship) => ({...ship, paused: ['hydroponics']})),
        paused: ['hydroponics'],
      }).turns,
    ).toBe(0)
  })
})
