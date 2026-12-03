/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../../create'
import {advanceBase} from '../../advance-base'
import {createBuildings} from '../../facilities'
import {installedProfessions} from '../../facility-workforce'
import {EMPTY_RESOURCES} from '../../catalog'
import type {Planet} from '../../types'
const home = createGame({cause: 'flare', seed: 731}).planets[0]
const developed = (level: number, consumables: number): Planet => {
  const buildings = createBuildings(home.id, {farm: 1, laboratory: 1, solar: 4}).map((building) =>
    building.kind === 'laboratory' ? {...building, level} : building,
  )
  return {
    ...home,
    buildings,
    deposits: {'energy-source': 0, food: 1000, metal: 0, rare: 0},
    formation: {...home.formation!, stellarTemperature: 255},
    habitat: 0.95,
    maxSpace: 20,
    naturalFood: {capacity: 1000, minimum: 10},
    population: 100,
    professions: installedProfessions(buildings),
    regeneration: 20,
    sources: {'energy-source': 0, food: 0, metal: 0, rare: 0},
    space: 20,
    warehouse: {...EMPTY_RESOURCES, consumables, food: 20},
  }
}
const run = (planet: Planet, turns: number) => {
  let current = planet
  let research = 0
  for (let turn = 0; turn < turns; turn += 1) {
    const result = advanceBase(current)
    expect(result.supported).toBe(true)
    expect(result.planet.warehouse.consumables).toBeGreaterThanOrEqual(0)
    current = result.planet
    research += result.research
  }
  return {planet: current, research}
}
describe('advanceBase development economy', () => {
  it('should keep basic production and research operating for 500 turns without metal or consumables', () => {
    const result = run(developed(1, 0), 500)
    expect(result.planet.population).toBe(100)
    expect(result.planet.warehouse.metal).toBe(0)
    expect(result.planet.warehouse.consumables).toBe(0)
    expect(result.research).toBe(1500)
  })
  it('should support advanced research for 100 turns while drawing measurable reserves', () => {
    const result = run(developed(3, 60), 100)
    expect(result.research).toBe(900)
    expect(result.planet.population).toBe(100)
    expect(result.planet.warehouse.consumables).toBeCloseTo(30)
    const paused = {
      ...result.planet,
      buildings: result.planet.buildings.map((building) =>
        building.kind === 'laboratory' ? {...building, enabled: false} : building,
      ),
    }
    const resting = run(paused, 100)
    expect(resting.research).toBe(0)
    expect(resting.planet.warehouse.consumables).toBeCloseTo(30)
  })
  it('should stop advanced output at exhaustion while basic survival remains intact', () => {
    const result = run(developed(3, 3), 30)
    expect(result.research).toBeCloseTo(90)
    expect(result.planet.warehouse.consumables).toBeCloseTo(0)
    expect(result.planet.population).toBe(100)
    expect(advanceBase(result.planet).research).toBe(0)
  })
})
