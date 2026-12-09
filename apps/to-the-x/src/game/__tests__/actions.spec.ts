import {describe, expect, it} from 'vitest'
import {applyAction} from '../actions'
import {BALANCE} from '../balance'
import {galaxyCatalog, systemDistance} from '../generation/galaxy'
import {copyGame} from '../state'
import {createReadyGame} from './fixtures/departure'
import {naturalFoodChange} from '../natural-food-change'
import {createGame} from '../create'
import {executeOrder} from '../orders'

describe('ecological restoration', () => {
  it('should restore a depleted planetary food source before launch without a food facility or stored food', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const planet = state.planets.find((entry) => entry.id === state.origin.planet)!
    planet.buildings = planet.buildings.filter((building) => building.kind !== 'farm')
    planet.deposits.food = 0
    planet.naturalFood = {capacity: 100, minimum: 25}
    planet.regeneration = 0
    state.cargo.food = 0
    planet.warehouse.food = 0
    const result = executeOrder(state, {planet: planet.id, type: 'restore'})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    const restored = result.state.planets.find((entry) => entry.id === planet.id)!
    expect(restored.deposits.food).toBe(26)
    expect(naturalFoodChange(restored)).toBeGreaterThan(0)
  })
})

describe('applyAction warp', () => {
  it.each([false, true])(
    'should reject an out of range warp even with a surveyed route and force=%s',
    (force) => {
      const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
      const target = galaxyCatalog(state).systems.find(
        (marker) => systemDistance(state, 's-0', marker.id) > BALANCE.warpRange,
      )!
      state.routes.push({from: 's-0', progress: 20, required: 20, to: target.id})
      const before = structuredClone(state)
      expect(applyAction(state, {force, target: target.id, type: 'warp'})).toBe('warp-out-of-range')
      expect(state).toEqual(before)
    },
  )
  it('should allow an unanalysed system within range when force is selected', () => {
    const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
    state.energy = BALANCE.warpStartEnergy
    const target = galaxyCatalog(state).systems.find(
      (marker) =>
        !state.discoveries.some((entry) => entry.system === marker.id) &&
        systemDistance(state, 's-0', marker.id) < BALANCE.warpRange,
    )!
    expect(applyAction(state, {force: true, target: target.id, type: 'warp'})).toBeNull()
    expect(state.location).toMatchObject({from: 's-0', kind: 'warp', to: target.id})
  })
})

describe('applyAction cruise', () => {
  it('should reject allocations over the remaining travel cost after navigation research', () => {
    const initial = createReadyGame({cause: 'flare', seed: 731})
    const state = copyGame({
      ...initial,
      energy: 30,
      location: {
        allocation: 12,
        distance: 5,
        from: 'talassa',
        kind: 'cruise',
        system: 's-1',
        target: 'verna',
      },
      upgrades: ['navigation'],
    })
    expect(executeOrder(state, {amount: 5, planet: 'verna', type: 'move'})).toEqual({
      ok: false,
      reason: 'capacity',
    })
    expect(executeOrder(state, {amount: 4, planet: 'verna', type: 'move'}).ok).toBe(true)
  })
})

describe('applyAction construction', () => {
  it.each([
    {jobs: [], reason: 'unavailable', unassigned: 0},
    {
      jobs: [expect.objectContaining({module: 'section', progress: 0})],
      reason: null,
      unassigned: 1,
    },
  ])(
    'should respect $unassigned unassigned people when starting expansion and preserve staffing',
    ({unassigned, reason, jobs}) => {
      const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
      state.location = {kind: 'orbit', planet: 'talassa', system: 's-1'}
      const professions = {crew: 30, researcher: 5, worker: 20}
      const population = professions.crew + professions.researcher + professions.worker + unassigned
      state.professions = {...professions}
      state.population = population

      expect(applyAction(state, {module: 'section', type: 'module'})).toBe(reason)
      expect(state.constructionJobs ?? []).toEqual(jobs)
      expect(state.population).toBe(population)
      expect(state.professions).toEqual(professions)
    },
  )
})

describe('applyAction moon settlement', () => {
  it('should settle a surveyed habitable moon under the same requirements as a planet', () => {
    const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
    const target = state.planets.find((planet) => planet.id === 'talassa')!
    target.satellite = {
      eccentricity: 0,
      orbit: 0.002,
      origin: 'impact',
      parent: 'cinder',
      period: 0.01,
    }
    target.surveyed = true
    state.location = {kind: 'orbit', planet: target.id, system: target.system}
    state.population = 100
    state.professions = {crew: 30, researcher: 0, worker: 0}
    expect(applyAction(state, {planet: target.id, population: 40, type: 'settle'})).toBeNull()
    expect(target.colony).toBe(true)
    expect(target.population).toBe(40)
    expect(target.buildings.map((building) => building.kind)).toEqual(['generator'])
    expect(state.population).toBe(60)
    expect(target.satellite.parent).toBe('cinder')
  })
  it.each([0.6999, 0.7])('should enforce the 70 percent settlement boundary: %s', (habitat) => {
    const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
    const planet = state.planets.find((entry) => entry.id === 'talassa')!
    planet.habitat = habitat
    planet.surveyed = true
    state.location = {kind: 'orbit', planet: planet.id, system: planet.system}
    state.population = 100
    state.professions = {crew: 30, researcher: 0, worker: 0}
    expect(applyAction(state, {planet: planet.id, population: 40, type: 'settle'})).toBe(
      habitat < 0.7 ? 'unavailable' : null,
    )
  })
  it('should preserve the existing habitat restriction for moons', () => {
    const state = copyGame(createReadyGame({cause: 'flare', seed: 731}))
    const target = state.planets.find((planet) => planet.id === 'talassa')!
    target.satellite = {
      eccentricity: 0,
      orbit: 0.002,
      origin: 'impact',
      parent: 'cinder',
      period: 0.01,
    }
    target.habitat = 0.4
    target.surveyed = true
    state.location = {kind: 'orbit', planet: target.id, system: target.system}
    const before = structuredClone(state)
    expect(applyAction(state, {planet: target.id, population: 40, type: 'settle'})).toBe(
      'unavailable',
    )
    expect(state).toEqual(before)
  })
})
