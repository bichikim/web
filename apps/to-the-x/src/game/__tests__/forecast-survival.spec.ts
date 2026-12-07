/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createSettlement} from './fixtures/settlement'
import {createCraft} from '../crafts'
import {createBuildings} from '../facilities'
import {forecastSurvival} from '../forecast-survival'
import {executeOrder} from '../orders'
import {installedProfessions} from '../facility-workforce'

describe('forecastSurvival', () => {
  it('should include retained cargo in a docked craft without changing its hold', () => {
    const base = createSettlement(200)
    const state = {
      ...base,
      cargo: {...base.cargo, food: 0},
      crafts: [
        {
          ...createCraft('miner', 'miner', 'miner'),
          hold: {
            ...base.cargo,
            alloy: 0,
            consumables: 0,
            'energy-source': 0,
            food: 24,
            metal: 0,
            rare: 0,
          },
        },
      ],
      planets: base.planets.map((planet) =>
        planet.id === 'talassa'
          ? {
              ...planet,
              buildings: createBuildings(planet.id, {generator: 1}),
              warehouse: {...planet.warehouse, food: 20},
            }
          : planet,
      ),
    }
    const before = structuredClone(state)
    expect(forecastSurvival({...state, crafts: []}).turns).toBe(10)
    expect(forecastSurvival(state).turns).toBe(20)
    expect(state).toEqual(before)
  })
  it('should apply the current birth policy to future living demand', () => {
    const base = createSettlement(200)
    const state = {
      ...base,
      cargo: {...base.cargo, food: 0},
      planets: base.planets.map((planet) =>
        planet.id === 'talassa'
          ? {
              ...planet,
              buildings: createBuildings(planet.id, {generator: 1}),
              warehouse: {...planet.warehouse, food: 200},
            }
          : planet,
      ),
    }
    expect(forecastSurvival(state).turns).toBe(100)
    expect(forecastSurvival({...state, birthPolicy: 'grow'}).turns).toBeLessThan(100)
  })
  it('should include an already-funded construction but never invent a new one', () => {
    const base = createSettlement(200)
    const buildings = createBuildings('talassa', {generator: 1})
    const state = {
      ...base,
      cargo: {...base.cargo, food: 0},
      planets: base.planets.map((planet) =>
        planet.id === 'talassa'
          ? {
              ...planet,
              buildings,
              professions: installedProfessions(buildings),
              warehouse: {...planet.warehouse, food: 80, metal: 15},
            }
          : planet,
      ),
    }
    expect(forecastSurvival(state).turns).toBe(40)
    const funded = executeOrder(state, {facility: 'farm', planet: 'talassa', type: 'facility'})
    if (!funded.ok) {
      throw new Error(funded.reason)
    }
    expect(forecastSurvival(funded.state).turns).toBeGreaterThan(40)
  })
  it('should account for the energy spent on an ongoing route observation', () => {
    const base = createSettlement(1000)
    const state = {
      ...base,
      energy: 400,
      modules: {...base.modules, battery: 10, reactor: 0, solar: 0},
      routes: [{from: 's-1', progress: 0, required: 20, to: 's-3'}],
    }
    const observing = {...state, routeTask: {allocation: 20, target: 's-3'}}
    expect(forecastSurvival(observing).turns).toBeLessThan(forecastSurvival(state).turns)
  })
  it('should distinguish 99 from 100 complete supported turns without modifying the game', () => {
    const state = createSettlement(100)
    const before = structuredClone(state)
    expect(forecastSurvival(state)).toMatchObject({eligible: 1, limited: false, turns: 100})
    expect(forecastSurvival(createSettlement(99)).turns).toBe(99)
    expect(state).toEqual(before)
  })
  it('should count a sufficient finite reserve instead of requiring an instantaneous food surplus', () => {
    const base = createSettlement(200)
    const state = {
      ...base,
      cargo: {...base.cargo, food: 0},
      modules: {...base.modules, hydroponics: 0},
      planets: base.planets.map((planet) =>
        planet.id === 'talassa'
          ? {
              ...planet,
              buildings: createBuildings(planet.id, {generator: 1}),
              warehouse: {...planet.warehouse, food: 200},
            }
          : planet,
      ),
    }
    expect(forecastSurvival(state).turns).toBe(100)
  })
  it('should exclude inaccessible reserves and short-lived bases from victory supply', () => {
    const base = createSettlement(99)
    const distant = {
      ...base,
      planets: base.planets.map((planet) =>
        planet.id === 'home-world'
          ? {...planet, warehouse: {...planet.warehouse, 'energy-source': 9999, food: 9999}}
          : planet,
      ),
    }
    expect(forecastSurvival(distant).turns).toBe(99)
    const doomed = {...base, planets: base.planets.map((planet) => ({...planet, years: 999}))}
    expect(forecastSurvival(doomed)).toMatchObject({eligible: 0, turns: 0})
  })
  it('should include ongoing extraction that depletes a colony energy source', () => {
    const base = createSettlement(100)
    const miner = {
      ...createCraft('miner', '채굴선', 'miner'),
      allocation: 10,
      job: 'energy-source' as const,
      planet: 'talassa',
      status: 'working' as const,
    }
    expect(forecastSurvival({...base, crafts: [miner]}).turns).toBeLessThan(100)
  })
  it('should cap a long prediction rather than label an unproven future infinite', () => {
    expect(forecastSurvival(createSettlement(10000))).toMatchObject({limited: true, turns: 1000})
  })
})
