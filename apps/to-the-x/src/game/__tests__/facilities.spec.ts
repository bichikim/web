/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {
  colonyOutput,
  createBuildings,
  facilityConsumption,
  facilityCost,
  facilityPotential,
  facilityStatus,
  lifeDemand,
} from '../facilities'
describe('colonyOutput', () => {
  it('should price successive improvements above basic construction with growing material demand', () => {
    expect(facilityCost({kind: 'farm', level: 1})).toEqual({food: 8, metal: 24})
    expect(facilityCost({kind: 'farm', level: 2})).toEqual({food: 13, metal: 39})
    expect(facilityPotential('farm', 3)).toMatchObject({consumables: 0.3, energy: 13.5, food: 18})
  })
  it('should show an advanced facility as stopped when its operating supplies are exhausted', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const buildings = createBuildings(home.id, {farm: 1, solar: 4}).map((building) =>
      building.kind === 'farm' ? {...building, level: 3} : building,
    )
    const planet = {
      ...home,
      buildings,
      formation: {...home.formation!, stellarTemperature: 255},
      regeneration: 20,
      warehouse: {...home.warehouse, consumables: 0},
    }
    expect(facilityStatus(planet, buildings[0])).toBe('정지')
  })
  it('should apply researched recovery and keep transport dependent on a powered relay', () => {
    const initial = createGame({cause: 'flare', seed: 731}).planets[0]
    const planet = {
      ...initial,
      buildings: createBuildings(initial.id, {
        farm: 2,
        generator: 8,
        relay: 1,
      }),
      habitat: 0.7,
      upgrades: ['recycling' as const],
    }
    const output = colonyOutput(planet)
    expect(output.habitat).toBe(planet.habitat)
    expect(output.demand).toBe(lifeDemand(planet.population))
    expect(output.recovery).toBeGreaterThan(0)
    expect(output.regeneration).toBe(planet.regeneration)
    expect(output.sharingRange).toBeGreaterThan(190)
    const unpowered = {
      ...planet,
      buildings: planet.buildings.filter((building) => building.kind !== 'generator'),
    }
    const stopped = colonyOutput(unpowered)
    expect(stopped.food).toBe(0)
    expect(stopped.habitat).toBe(planet.habitat)
    expect(stopped.demand).toBe(lifeDemand(planet.population))
    expect(stopped.recovery).toBe(output.recovery)
    expect(stopped.regeneration).toBe(planet.regeneration)
    expect(stopped.sharingRange).toBe(190)
  })
  it('should leave fully depleted naturally produced food unrecovered until restoration is funded', () => {
    const initial = createGame({cause: 'flare', seed: 731}).planets[0]
    const planet = {
      ...initial,
      buildings: createBuildings(initial.id, {farm: 1, generator: 6}),
      deposits: {...initial.deposits, food: 0},
    }
    expect(colonyOutput(planet).food).toBe(0)
  })
  it('should apply the same production rules regardless of a legacy planet name', () => {
    const planet = createGame({cause: 'flare', seed: 731}).planets[0]
    expect(facilityPotential('farm', 1, {...planet, id: 'talassa'})).toEqual(
      facilityPotential('farm', 1, planet),
    )
  })
  it('should limit generator output to available energy sources and stop it at exhaustion', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const planet = {
      ...home,
      buildings: createBuildings(home.id, {generator: 2}),
      deposits: {...home.deposits, 'energy-source': 1},
      sources: {...home.sources, 'energy-source': 0},
      warehouse: {...home.warehouse, 'energy-source': 0},
    }
    expect(colonyOutput(planet)).toMatchObject({'energy-source': 1, generation: 9})
    expect(
      colonyOutput({...planet, deposits: {...planet.deposits, 'energy-source': 0}}),
    ).toMatchObject({
      'energy-source': 0,
      generation: 0,
      lifeSupported: false,
    })
  })
  it('should never produce more food than remains in the source reservoir', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const planet = {...home, deposits: {...home.deposits, food: 1}, naturalFood: undefined}
    expect(colonyOutput(planet).food).toBe(1)
  })
  it('should attribute resident food once while reducing generator processing with staffing', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const building = {...home.buildings.find((entry) => entry.kind === 'generator')!, staff: 5}
    expect(facilityConsumption(building)).toMatchObject({'energy-source': 0.5, food: 5 / 30})
    const planet = {...home, buildings: [building]}
    expect(colonyOutput(planet)).toMatchObject({'energy-source': 0.5, generation: 4.5})
    expect(facilityConsumption({...building, enabled: false})).toMatchObject({
      energy: 0,
      'energy-source': 0,
      food: 5 / 30,
    })
  })
})
