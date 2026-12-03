/** @vitest-environment node */
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest'
import type {GameState} from '../../types'
const patch = {
  balance: {initialPopulation: 250},
  conversions: {
    cultivate: {outputs: {food: 6}},
    react: {inputs: {'energy-source': 1}, outputs: {energy: 40}},
  },
  facilities: {farm: {levels: [1, 2, 7]}},
  initial: {
    home: {warehouse: {metal: 777}},
    mothership: {crafts: {scout: 1}, modules: {hangar: 1, shield: 1}},
  },
}
let state: GameState
beforeAll(async () => {
  vi.resetModules()
  vi.doMock('../custom.json', () => ({default: patch}))
  const {createGame} = await import('../../create')
  state = createGame({cause: 'flare', seed: 731})
})
afterAll(() => {
  vi.doUnmock('../custom.json')
  vi.resetModules()
})
describe('application settings consumers', () => {
  it('should create a home from custom starting population and stock', () => {
    expect(state.planets[0].population).toBe(250)
    expect(state.planets[0].warehouse.metal).toBe(777)
  })
  it('should construct the configured initial ship and preserve it through save restoration', async () => {
    const {advanceMothership} = await import('../../departure')
    const {copyGame} = await import('../../state')
    const {decodeSave, encodeSave} = await import('../../save')
    const ship = copyGame({
      ...state,
      energy: 100,
      mothership: {kind: 'building', progress: 30, required: 30},
    })
    advanceMothership(ship)
    expect(ship.modules.shield).toBe(1)
    expect(ship.crafts.map((craft) => craft.role)).toEqual(['scout'])
    const restored = decodeSave(encodeSave(ship))
    expect(restored).not.toBeNull()
    expect(restored?.modules.shield).toBe(1)
  })
  it('should use the same per-level capacity and recipe in reference and actual production', async () => {
    const {facilityPotential} = await import('../../facility-potential')
    const {colonyProduction} = await import('../../colony-production')
    const {createBuildings} = await import('../../facilities')
    const planet = state.planets[0]
    const buildings = createBuildings(planet.id, {farm: 1, generator: 10}).map((building) => ({
      ...building,
      level: building.kind === 'farm' ? 3 : 1,
    }))
    const production = colonyProduction({
      ...planet,
      buildings,
      deposits: {...planet.deposits, 'energy-source': 1000, food: 1000},
      naturalFood: {capacity: 2000, minimum: 1},
      regeneration: 100,
    })
    expect(facilityPotential('farm', 3).food).toBe(42)
    expect(production.produced.food).toBe(42)
  })
  it('should apply the configured reactor recipe to onboard energy and energy source use', async () => {
    const {prepareEnergy} = await import('../../prepare-energy')
    const modules = Object.fromEntries(
      Object.keys(state.modules).map((key) => [key, 0]),
    ) as GameState['modules']
    const result = prepareEnergy({
      ...state,
      cargo: {...state.cargo, 'energy-source': 5},
      hull: 100,
      modules: {...modules, reactor: 1},
      mothership: {kind: 'ready'},
    })
    expect(result.generated).toBe(40)
    expect(result.cargo['energy-source']).toBe(4)
  })
})
