import {createBeltGame} from './fixtures/asteroids'
/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceBase} from '../advance-base'
import {advanceCrafts, createCraft} from '../crafts'
import {createBuildings} from '../facilities'
import {installedProfessions} from '../facility-workforce'
import {copyGame} from '../state'
const initial = createBeltGame()
const withSupplies = () => {
  const state = copyGame(initial)
  state.mothership = {kind: 'ready'}
  state.hull = 100
  state.energy = 30
  state.cargo.food = 10
  state.cargo.consumables = 10
  state.upgrades = ['logistics']
  return state
}
describe('extraction allocation', () => {
  it('should mine finite belt ore using a deployed miner without creating natural resources', () => {
    const state = withSupplies()
    const belt = state.planets.find((planet) => planet.belt !== undefined)!
    const before = belt.deposits.metal
    state.crafts = [
      {...createCraft('miner', 'miner', 'miner'), job: 'metal', planet: belt.id, status: 'working'},
    ]
    advanceCrafts(state)
    expect(state.cargo.metal).toBeGreaterThan(0)
    expect(belt.deposits.metal).toBe(before - state.cargo.metal)
    expect(belt.deposits.food).toBe(0)
    expect(belt.regeneration).toBe(0)
  })
  it('should share a limited deposit between working craft rather than favor their array order', () => {
    const state = withSupplies()
    const planet = state.planets[0]
    planet.deposits.metal = 3
    state.crafts = ['first', 'second'].map((id) => ({
      ...createCraft(id, id, 'miner'),
      job: 'metal' as const,
      planet: planet.id,
      status: 'working' as const,
    }))
    advanceCrafts(state)
    expect(state.cargo.metal).toBe(3)
    expect(planet.deposits.metal).toBe(0)
    expect(state.crafts.map((craft) => craft.energy)).toEqual([3, 3])
  })
  it('should spend a natural harvest budget once across craft and planetary processing', () => {
    const state = withSupplies()
    const planet = state.planets[0]
    planet.deposits.food = 100
    planet.naturalFood = {capacity: 100, minimum: 10}
    planet.population = 60
    planet.regeneration = 4
    planet.formation = null
    planet.buildings = createBuildings(planet.id, {farm: 1, solar: 1})
    planet.professions = installedProfessions(planet.buildings)
    planet.warehouse.food = 20
    state.crafts = [
      {
        ...createCraft('miner', 'miner', 'miner'),
        job: 'food',
        planet: planet.id,
        status: 'working',
      },
    ]
    const harvested = advanceCrafts(state)
    const result = advanceBase(planet, 'maintain', harvested.get(planet.id)).planet
    expect(state.cargo.food).toBe(13)
    expect(result.deposits.food).toBe(100)
    expect(result.warehouse.food).toBe(18)
  })
})
