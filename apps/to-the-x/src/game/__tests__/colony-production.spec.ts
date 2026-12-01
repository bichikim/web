/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {createBuildings} from '../facilities'
import {advanceBase} from '../advance-base'
import {colonyProduction, insolation} from '../colony-production'
import {advanceTurn} from '../turn'
import {RESEARCH} from '../catalog'
import {newMothership} from '../new-mothership'
const home = createGame({cause: 'flare', seed: 731}).planets[0]
describe('colonyProduction', () => {
  const developed = (level: number, consumables: number, staff = 10) => ({
    ...home,
    buildings: createBuildings(home.id, {farm: 1, solar: 6}).map((building) =>
      building.kind === 'farm' ? {...building, level, staff} : building,
    ),
    formation: {...home.formation!, stellarTemperature: 255},
    regeneration: 50,
    warehouse: {...home.warehouse, consumables},
  })
  it('should keep basic food production available without consumables', () => {
    const output = colonyProduction(developed(1, 0))
    expect(output.produced.food).toBe(6)
    expect(output.consumed.consumables ?? 0).toBe(0)
  })
  it('should use recovered food source while preserving the natural regeneration threshold', () => {
    const base = developed(1, 0)
    const planet = {
      ...base,
      deposits: {...base.deposits, food: 91},
      naturalFood: {capacity: 150, minimum: 90},
      regeneration: 8,
      sources: {...base.sources, food: 2},
    }
    expect(colonyProduction(planet).produced.food).toBe(2)
    expect(advanceBase(planet).planet.deposits.food).toBe(99)
  })
  it('should grow power and consumable demand faster than advanced food output', () => {
    const output = colonyProduction(developed(3, 10))
    expect(output.produced.food).toBe(18)
    expect(output.consumed.energy).toBeCloseTo(13.5)
    expect(output.consumed.consumables).toBeCloseTo(0.3)
  })
  it('should allocate scarce consumables to actual work without spending more than stock', () => {
    const output = colonyProduction(developed(3, 0.15))
    expect(output.produced.food).toBeCloseTo(9)
    expect(output.consumed.energy).toBeCloseTo(6.75)
    expect(output.consumed.consumables).toBeCloseTo(0.15)
  })
  it('should scale advanced operating demand with staffing and stop it when disabled', () => {
    const planet = developed(3, 10, 5)
    const half = colonyProduction(planet)
    expect(half.produced.food).toBe(9)
    expect(half.consumed.consumables).toBeCloseTo(0.15)
    const stopped = colonyProduction({
      ...planet,
      buildings: planet.buildings.map((building) =>
        building.kind === 'farm' ? {...building, enabled: false} : building,
      ),
    })
    expect(stopped.produced.food ?? 0).toBe(0)
    expect(stopped.consumed.consumables ?? 0).toBe(0)
  })
  it('should not turn tidal heat into additional sunlight for a moon', () => {
    const planet = {
      ...home,
      formation: {...home.formation!, stellarTemperature: 100, temperature: 800},
    }
    expect(insolation(planet)).toBe(
      insolation({...planet, formation: {...planet.formation, temperature: 100}}),
    )
    expect(insolation(planet)).toBeLessThan(
      insolation({...planet, formation: {...planet.formation, stellarTemperature: 800}}),
    )
  })
  it('should process ore and manufacture usable stock without reusing same-turn metal', () => {
    const planet = {
      ...home,
      buildings: createBuildings(home.id, {foundry: 1, mine: 1, solar: 2, workshop: 1}),
      formation: {...home.formation!, temperature: 255},
      population: 30,
      warehouse: {...home.warehouse, alloy: 0, consumables: 0, food: 20, metal: 4},
    }
    const result = advanceBase(planet).planet
    expect(result.warehouse.metal).toBe(6)
    expect(result.warehouse.alloy).toBe(2)
    expect(result.warehouse.consumables).toBe(3)
    expect(result.deposits.metal).toBe(planet.deposits.metal - 6)
    expect(result.warehouse.food).toBe(19)
  })
  it('should power basic food, mining and supply production with one staffed generator', () => {
    const planet = {
      ...home,
      buildings: createBuildings(home.id, {farm: 1, generator: 1, mine: 1, workshop: 1}),
      population: 40,
    }
    const output = colonyProduction(planet)
    expect(output.energy).toBe(1)
    expect(output.produced).toMatchObject({consumables: 3, energy: 9, food: 6, metal: 6})
  })
  it('should recover consumed food into stored source stock without reviving a depleted ecosystem', () => {
    const planet = {
      ...home,
      buildings: createBuildings(home.id, {solar: 1}),
      deposits: {...home.deposits, food: 0},
      formation: {...home.formation!, temperature: 255},
      population: 30,
      upgrades: ['recycling' as const],
      warehouse: {...home.warehouse, food: 4},
    }
    const result = advanceBase(planet).planet
    expect(result.warehouse.food).toBe(3)
    expect(result.sources.food).toBe(0.25)
    expect(result.deposits.food).toBe(0)
  })
  it('should apply completed research to all colonies and ships, including newly built ships', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const remote = {...initial.planets[1], colony: true, population: 30}
    const result = advanceTurn({
      ...initial,
      fleet: [newMothership(initial, 2)],
      planets: [initial.planets[0], remote],
      research: {
        ...initial.research,
        active: 'recycling',
        progress: {...initial.research.progress, recycling: RESEARCH.recycling.required},
      },
    })
    expect(result.research.completed).toContain('recycling')
    expect(result.planets.map(({upgrades}) => upgrades)).toEqual([['recycling'], ['recycling']])
    expect(result.upgrades).toContain('recycling')
    expect(result.fleet?.[0].upgrades).toContain('recycling')
    expect(newMothership(result, 3).upgrades).toContain('recycling')
  })
})
