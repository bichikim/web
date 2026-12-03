import {expect, it} from 'vitest'
import {createGame} from '../create'
import {buildingSpace, initialSettlementSpace} from '../facilities'
import {developmentCapacity} from '../generation/development-area'
import {executeOrder} from '../orders'
import {settlementStatus} from '../settlement-status'
import type {GameState} from '../types'

it.each([0, 731])('should derive the home maximum from its own terrain for seed %i', (seed) => {
  const state = createGame({cause: 'flare', galaxy: 'spiral', seed})
  const [home] = state.planets
  expect(home.maxSpace).toBe(developmentCapacity(home, seed, true))
  expect(home.maxSpace).toBeGreaterThan(developmentCapacity(home, seed))
  expect(home.space).toBeGreaterThanOrEqual(buildingSpace(home))
  expect(home.space).toBeLessThanOrEqual(home.maxSpace)
})

it('should apply the terrain cap when settling and stop expansion at that cap', () => {
  const initial = createGame({cause: 'flare', seed: 731})
  const [home] = initial.planets
  const planet = {
    ...home,
    buildings: [],
    colony: false,
    destroyAtTurn: undefined,
    habitat: 0.82,
    id: `${home.id}-settlement`,
    maxSpace: 100,
    population: 0,
    space: initialSettlementSpace,
  }
  const state: GameState = {
    ...initial,
    cargo: {...initial.cargo, alloy: 40, consumables: 15, food: 100, metal: 100},
    energy: 100,
    hull: 100,
    location: {kind: 'orbit', planet: planet.id, system: planet.system},
    mothership: {kind: 'ready'},
    phase: 'journey',
    planets: [...initial.planets, planet],
    population: 100,
    research: {...initial.research, completed: ['cultivation']},
  }
  const settled = executeOrder(state, {planet: planet.id, population: 45, type: 'settle'})
  expect(settled).toMatchObject({ok: true})
  if (!settled.ok) {
    return
  }
  const capacity = developmentCapacity(planet, initial.seed)
  expect(capacity).toBeGreaterThan(initialSettlementSpace)
  const colony = settled.state.planets.at(-1)!
  expect(colony).toMatchObject({colony: true, maxSpace: capacity})
  expect(colony.upgrades).toContain('cultivation')
  expect(settlementStatus(colony, settled.state.turn)).toBe('outpost')

  const nearingCapacity: GameState = {
    ...settled.state,
    planets: settled.state.planets.map((entry) =>
      entry.id === planet.id ? {...entry, space: capacity - 1} : entry,
    ),
  }
  const reclaimed = executeOrder(nearingCapacity, {planet: planet.id, type: 'reclaim'})
  expect(reclaimed).toMatchObject({ok: true})
  if (reclaimed.ok) {
    expect(reclaimed.state.planets.at(-1)).toMatchObject({space: capacity})
    expect(executeOrder(reclaimed.state, {planet: planet.id, type: 'reclaim'})).toEqual({
      ok: false,
      reason: 'capacity',
    })
  }
})
