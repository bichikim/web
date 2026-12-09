import {createReadyGame} from './departure'
import {EMPTY_RESOURCES} from '../../catalog'
import {createBuildings} from '../../facilities'
import {installedProfessions} from '../../facility-workforce'
import type {GameState} from '../../types'

const initial = createReadyGame({cause: 'flare', seed: 731})
/** A staffed, surveyed base with one unit of source-energy use per turn. */
export const createSettlement = (energySource: number): GameState => ({
  ...initial,
  crafts: [],
  location: {kind: 'orbit', planet: 'talassa', system: 's-1'},
  phase: 'journey',
  planets: initial.planets.map((planet) => {
    if (planet.id !== 'talassa') {
      return {...planet, colony: false, population: 0, warehouse: {...EMPTY_RESOURCES}}
    }
    const buildings = createBuildings(planet.id, {farm: 2, generator: 1})
    return {
      ...planet,
      buildings,
      colony: true,
      deposits: {...planet.deposits, 'energy-source': energySource},
      habitat: 0.9,
      population: 30,
      professions: installedProfessions(buildings),
      surveyed: true,
    }
  }),
  population: 30,
  turn: 10,
})
