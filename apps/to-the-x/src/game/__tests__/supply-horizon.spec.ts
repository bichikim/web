/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {createBuildings} from '../facilities'
import {installedProfessions} from '../facility-workforce'
import {supplyHorizon} from '../supply-horizon'

const home = createGame({cause: 'flare', seed: 731}).planets[0]
describe('supplyHorizon', () => {
  it('should stop at the actual food shortage or energy-source depletion', () => {
    const buildings = createBuildings(home.id, {generator: 1})
    const planet = {
      ...home,
      buildings,
      deposits: {...home.deposits, 'energy-source': 100},
      population: 30,
      professions: installedProfessions(buildings),
      sources: {...home.sources, 'energy-source': 0},
      warehouse: {...home.warehouse, 'energy-source': 0, food: 10},
    }
    expect(supplyHorizon(planet)).toBe(10)
    expect(supplyHorizon({...planet, deposits: {...planet.deposits, 'energy-source': 3}})).toBe(3)
  })
  it('should account for a declining source below its maintenance threshold', () => {
    const buildings = createBuildings(home.id, {farm: 1, generator: 1})
    const planet = {
      ...home,
      buildings,
      deposits: {...home.deposits, 'energy-source': 200, food: 9},
      naturalFood: {capacity: 100, minimum: 10},
      population: 30,
      professions: installedProfessions(buildings),
      sources: {...home.sources, 'energy-source': 0},
      warehouse: {...home.warehouse, food: 3},
    }
    expect(supplyHorizon(planet)).toBe(3)
  })
})
