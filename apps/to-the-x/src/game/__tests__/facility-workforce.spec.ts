import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {colonyOutput, createBuildings} from '../facilities'
import {facilityEfficiency} from '../facility-efficiency'
import {normalizeWorkforce, unassignedPopulation} from '../facility-workforce'

const home = createGame({cause: 'flare', seed: 731}).planets[0]

describe('normalizeWorkforce', () => {
  it('should retain staffed jobs and allocate only the remaining residents to vacant facilities', () => {
    const [first, second] = createBuildings(home.id, {farm: 2})
    const colony = {
      ...home,
      buildings: [{...first, staff: 0}, second],
      population: 22,
      professions: {crew: 8, researcher: 0, worker: 10},
    }
    const staffed = normalizeWorkforce(colony)
    expect(staffed.buildings.map(({staff}) => staff)).toEqual([4, 10])
    expect(staffed.professions).toEqual({crew: 8, researcher: 0, worker: 14})
    expect(unassignedPopulation(staffed)).toBe(0)
    expect(colony.buildings[0].staff).toBe(0)
    expect(normalizeWorkforce(staffed)).toEqual(staffed)
  })

  it('should reallocate jobs after resident losses without assigning the same person twice', () => {
    const reduced = normalizeWorkforce({...home, population: 45})
    expect(reduced.professions.crew).toBe(home.professions.crew)
    expect(reduced.buildings.reduce((sum, building) => sum + building.staff, 0)).toBe(
      45 - home.professions.crew,
    )
    expect(unassignedPopulation(reduced)).toBe(0)
    const empty = normalizeWorkforce({...home, population: 0})
    expect(empty.buildings.every(({staff}) => staff === 0)).toBe(true)
  })
})

it('should scale output to staffing and cap performance at the required headcount', () => {
  const farm = home.buildings.find((building) => building.kind === 'farm')!
  const half = {...farm, staff: 5}
  expect(facilityEfficiency(half)).toBe(0.5)
  expect(facilityEfficiency({...farm, staff: 20})).toBe(1)
  const planet = {
    ...home,
    buildings: home.buildings.map((building) => (building.id === farm.id ? half : building)),
    regeneration: 100,
  }
  expect(colonyOutput(planet).food).toBe(
    colonyOutput({...planet, buildings: home.buildings}).food - 3,
  )
})
