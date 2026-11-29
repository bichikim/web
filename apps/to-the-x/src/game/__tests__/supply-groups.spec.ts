import {describe, expect, it, vi} from 'vitest'
import * as sharing from '../resource-sharing'
import {supplyGroups} from '../supply-groups'
import {copyGame} from '../state'
import {createSettlement} from './fixtures/settlement'
import {selfSupportingFleet} from './fixtures/fleet'

describe('supplyGroups', () => {
  it('should yield colonies and connected triples in the existing order', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    state.mothership = {kind: 'unbuilt'}
    state.planets = [0, 1, 2, 3].map((index) => ({
      ...base,
      habitat: index === 0 ? 0.95 : 0.8,
      id: `base-${index}`,
    }))
    expect([...supplyGroups(state)].map((group) => group.bases)).toEqual([
      ['base-0'],
      ['base-0', 'base-1', 'base-2'],
      ['base-0', 'base-1', 'base-3'],
      ['base-0', 'base-2', 'base-3'],
      ['base-1', 'base-2', 'base-3'],
    ])
  })
  it('should not inspect later fleet candidates when the consumer stops at a colony', () => {
    const state = copyGame(createSettlement(200))
    state.planets.find((planet) => planet.id === 'talassa')!.habitat = 0.95
    let reads = 0
    Object.defineProperty(state, 'fleet', {
      get: () => {
        reads += 1
        return []
      },
    })
    const groups = supplyGroups(state)
    expect(groups.next().value).toEqual({bases: ['talassa'], eligible: 1, ships: []})
    groups.return()
    expect(reads).toBe(0)
  })
  it('should bound connectivity checks when requesting only the first outpost triple', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    const count = 12
    state.planets = Array.from({length: count}, (_, index) => ({
      ...base,
      habitat: 0.8,
      id: `base-${index}`,
    }))
    const checks = vi.spyOn(sharing, 'canExchange')
    try {
      const groups = supplyGroups(state)
      expect(groups.next().value).toEqual({
        bases: ['base-0', 'base-1', 'base-2'],
        eligible: 3,
        ships: [],
      })
      groups.return()
      expect(checks.mock.calls.length).toBeLessThanOrEqual(count * 2)
    } finally {
      checks.mockRestore()
    }
  })
  it('should distinguish a full colony from three mutually reachable outposts', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    base.habitat = 0.89
    expect([...supplyGroups(state)]).toEqual([])
    base.habitat = 0.9
    expect([...supplyGroups(state)].some((group) => group.bases.includes(base.id))).toBe(true)
    const outposts = [0, 1, 2].map((index) => ({
      ...base,
      habitat: 0.8,
      id: `base-${index}`,
      x: index * 80,
      y: 0,
    }))
    state.planets = outposts
    expect([...supplyGroups(state)]).toHaveLength(1)
    state.planets = outposts.map((planet, index) => ({...planet, x: index * 150}))
    expect([...supplyGroups(state)]).toEqual([])
    state.planets = state.planets.map((planet) => ({...planet, upgrades: ['logistics']}))
    expect([...supplyGroups(state)]).toHaveLength(1)
  })
  it('should require three inhabited ships to exchange resources with every other ship', () => {
    const state = copyGame(selfSupportingFleet())
    expect([...supplyGroups(state)].some((group) => group.ships.length === 3)).toBe(true)
    state.fleet![1].location = {kind: 'orbit', planet: 'eden', system: 's-2'}
    expect([...supplyGroups(state)]).toEqual([])
  })
  it('should support a fleet orbiting a star without a planetary anchor', () => {
    const state = copyGame(selfSupportingFleet())
    state.location = {kind: 'orbit', planet: 'star:s-1', system: 's-1'}
    state.fleet = state.fleet!.map((ship) => ({...ship, location: {...state.location}}))
    expect([...supplyGroups(state)]).toHaveLength(1)
  })
  it('should let fleet-only consumers skip otherwise valid colony and outpost candidates', () => {
    const state = copyGame(selfSupportingFleet())
    const base = {
      ...state.planets[0],
      colony: true,
      destroyAtTurn: undefined,
      habitat: 0.95,
      population: 50,
      surveyed: true,
      years: 2000,
    }
    state.planets = [0, 1, 2].map((index) => ({...base, id: `base-${index}`}))
    state.location = {kind: 'orbit', planet: `star:${base.system}`, system: base.system}
    state.fleet = state.fleet!.map((ship) => ({...ship, location: {...state.location}}))
    const groups = [...supplyGroups(state)]
    expect(groups.some((group) => group.bases.length > 0)).toBe(true)
    expect([...supplyGroups(state, 'ships')]).toEqual(
      groups.filter((group) => group.ships.length > 0),
    )
  })
  it('should judge the home by the same lifetime and population rules as every other base', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    base.habitat = 0.95
    state.origin = {planet: base.id, system: base.system}
    expect([...supplyGroups(state)]).toHaveLength(1)
    base.destroyAtTurn = state.turn + 5
    expect([...supplyGroups(state)]).toEqual([])
    base.destroyAtTurn = state.turn + 200
    expect([...supplyGroups(state)]).toHaveLength(1)
    base.years = 999
    expect([...supplyGroups(state)]).toEqual([])
  })
})
