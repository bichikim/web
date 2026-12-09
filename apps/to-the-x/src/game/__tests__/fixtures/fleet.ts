import {deployedGame} from './crafts'
import {captureMothership} from '../../mothership-fleet'
import {EMPTY_RESOURCES} from '../../catalog'
import type {GameState} from '../../types'
const SECOND_SHIP = 2
const THIRD_SHIP = 3
export const selfSupportingFleet = (): GameState => {
  const initial = deployedGame()
  const state: GameState = {
    ...initial,
    cargo: {...EMPTY_RESOURCES},
    crafts: [],
    garden: 24,
    homeDeadline: 0,
    modules: {...initial.modules, hydroponics: 2, solar: 4},
    phase: 'journey',
    planets: initial.planets.map((planet) => ({
      ...planet,
      buildings: [],
      colony: false,
      population: 0,
      warehouse: {...EMPTY_RESOURCES},
    })),
    population: 40,
    professions: {crew: 10, researcher: 0, worker: 20},
  }
  return {
    ...state,
    fleet: [SECOND_SHIP, THIRD_SHIP].map((index) => ({
      ...structuredClone(captureMothership(state)),
      shipId: `mothership-${index}`,
      shipName: `모함 아크 ${index}`,
    })),
  }
}
