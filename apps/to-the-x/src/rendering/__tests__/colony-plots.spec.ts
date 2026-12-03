import {expect, it} from 'vitest'
import {createBuildings} from '../../game/facilities'
import {FACILITIES} from '../../game/catalog'
import {colonyPlots} from '../colony-plots'
import {createColonyTerrain} from '../../game/generation/colony-terrain'
import {createGame} from '../../game/create'

const planet = {
  buildings: createBuildings('colony-1', {'construction-yard': 1, farm: 1}),
  formation: null,
  habitat: 0.9,
  id: 'colony-1',
  maxSpace: 24,
  name: '카메로',
  space: 18,
}

it('should reserve four connected hexes per unit while covering closed terrain', () => {
  const plots = colonyPlots(planet, createColonyTerrain(planet))
  const opened = plots.filter((plot) => plot.district !== undefined)
  expect(opened).toHaveLength(4 * planet.space)
  expect(plots.filter(({cell}) => cell.corners.length === 5)).toHaveLength(12)
  expect(opened.every(({cell}) => cell.corners.length === 6)).toBe(true)
  expect(plots.some((plot) => plot.district === undefined)).toBe(true)
  for (const building of planet.buildings) {
    expect(plots.filter((plot) => plot.building === building.id)).toHaveLength(
      4 * FACILITIES[building.kind].space,
    )
  }
  for (const id of new Set(opened.map((plot) => plot.district))) {
    const cells = opened.filter((plot) => plot.district === id).map((plot) => plot.cell)
    expect(cells).toHaveLength(4)
    const connected = new Set([cells[0].id])
    for (const _cell of cells) {
      cells.forEach(({id: index, neighbors}) => {
        if (neighbors.some((neighbor) => connected.has(neighbor))) {
          connected.add(index)
        }
      })
    }
    expect(connected.size).toBe(4)
  }
})

it('should keep existing plots in place when more construction area opens', () => {
  const terrain = createColonyTerrain(planet)
  const before = colonyPlots(planet, terrain).filter((plot) => plot.district !== undefined)
  const after = colonyPlots({...planet, space: 21}, terrain)
  expect(after.filter((plot) => plot.district !== undefined)).toHaveLength(84)
  expect(before.map((plot) => after[plot.cell.id])).toEqual(before)
})

it('should open home districts on both of two continents divided by ocean', () => {
  const terrain = {
    hasOcean: true,
    heightAt: (horizontal: number) =>
      Math.abs(Math.sin(2 * Math.PI * horizontal)) > 0.4 ? 0.6 : 0,
  }
  const plots = colonyPlots({...planet, buildings: [], space: 2}, terrain, true)
  const opened = plots.filter(({district}) => district !== undefined)
  expect(opened).toHaveLength(8)
  expect(opened.filter(({cell}) => cell.center.z > 0)).toHaveLength(4)
  expect(opened.filter(({cell}) => cell.center.z < 0)).toHaveLength(4)
})

it.each([0, 17, 731])('should fit the generated maximum on dry land for seed %i', (seed) => {
  const [home] = createGame({cause: 'flare', seed}).planets
  const terrain = createColonyTerrain(home, seed)
  const capacity = home.maxSpace
  const plots = colonyPlots({...home, space: capacity}, terrain, true)
  expect(
    new Set(plots.flatMap(({district}) => (district === undefined ? [] : [district]))).size,
  ).toBe(capacity)
})
