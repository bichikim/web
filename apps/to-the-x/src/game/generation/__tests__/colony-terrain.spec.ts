import {expect, it} from 'vitest'
import {createColonyTerrain} from '../colony-terrain'
import {developmentCapacity} from '../development-area'
import {generatePlanet} from '../planet'
import type {Star} from '../../types'

const planet = {formation: null, habitat: 0.95, id: 's-1-1', name: '보니메'}
const LATITUDES = 11
const LONGITUDES = 96
const landProfile = (terrain: ReturnType<typeof createColonyTerrain>) =>
  Array.from({length: LATITUDES}, (_, row) => {
    const land = Array.from({length: LONGITUDES}, (_, column) =>
      Number(terrain.heightAt(column / LONGITUDES, (row + 1) / (LATITUDES + 1)) > 0.12),
    )
    return land.reduce((sum, value) => sum + value, 0) / LONGITUDES
  })

it('should vary the land distribution beyond a longitude rotation while reproducing the same planet', () => {
  const first = landProfile(createColonyTerrain(planet))
  const second = landProfile(createColonyTerrain({...planet, id: 's-1-2'}))
  const difference = first.reduce((sum, row, index) => sum + Math.abs(row - second[index]), 0)
  expect(difference / LATITUDES).toBeGreaterThan(0.12)
  expect(landProfile(createColonyTerrain(planet))).toEqual(first)
})

it('should vary development capacity with the land area at the same radius', () => {
  const star: Star = {
    age: 4,
    diskMass: 6000,
    lifetime: 10,
    luminosity: 1,
    mass: 1,
    metallicity: 0,
    snowLine: 2.7,
    spectral: 'G',
    system: 's-1',
    temperature: 5772,
  }
  const rocky = generatePlanet(
    {core: 1, gas: 0, id: planet.id, name: planet.name, orbit: 1},
    star,
    () => 0.5,
    () => 0.5,
  )
  const capacities = Array.from({length: 8}, (_, seed) => developmentCapacity(rocky, seed))
  expect(new Set(capacities).size).toBeGreaterThan(1)
  expect(developmentCapacity(rocky, 0)).toBe(capacities[0])
  const icy = {...rocky, formation: {...rocky.formation!, kind: 'icy' as const}}
  expect(Math.max(...capacities)).toBeLessThan(developmentCapacity(icy, 0))
})
