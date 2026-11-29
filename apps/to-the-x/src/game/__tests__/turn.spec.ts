import {galaxyCatalog, systemDistance} from '../generation/galaxy'
import {generateSystem} from '../generation/universe'
import {warpReach} from '../warp-reach'
import type {GameState} from '../types'
/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame as createGame} from './fixtures/departure'
import {cancelOrder, projectOrders, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {createGame as createFreshGame} from '../create'
import {copyGame, spendableEnergy} from '../state'
import {nearbySystem} from './fixtures/nearby'
import {createSettlement} from './fixtures/settlement'
describe('advanceTurn', () => {
  it('should keep a resource-supported settlement playable across economic turns', () => {
    let state = createSettlement(200)
    for (let turn = 0; turn < 8; turn += 1) {
      state = advanceTurn(state)
    }
    expect(state.populationChange).toBe(0)
    expect(state.phase).toBe('journey')
  })
  it(
    [
      'should reserve orders without spending the actual stock and release reservations ',
      'on cancellation',
    ].join(''),
    () => {
      const state = createGame({cause: 'flare', seed: 17})
      const planned = queueOrder(state, {module: 'battery', type: 'module'})
      expect(planned.ok).toBe(true)
      if (!planned.ok) {
        return
      }
      expect(planned.state.cargo).toEqual(state.cargo)
      expect(spendableEnergy(projectOrders(planned.state))).toBeLessThan(spendableEnergy(state))
      expect(cancelOrder(planned.state, 0).orders).toEqual([])
      expect(spendableEnergy(projectOrders(cancelOrder(planned.state, 0)))).toBe(
        spendableEnergy(state),
      )
    },
  )
  it('should reject an unpowered order without spending energy or materials', () => {
    const state = {...createGame({cause: 'flare', seed: 17}), energy: 0}
    const result = queueOrder(state, {module: 'battery', type: 'module'})
    expect(result.ok).toBe(false)
    expect(state.orders).toEqual([])
    expect(state.energy).toBe(0)
  })
  it(
    [
      'should spend mothership energy each turn to survey a warp route and share no ',
      'extra movement cost',
    ].join(''),
    () => {
      const state = createGame({cause: 'flare', seed: 17})
      const planned = queueOrder(state, {amount: 8, target: 's-1', type: 'route'})
      expect(planned.ok).toBe(true)
      if (!planned.ok) {
        return
      }
      const next = advanceTurn(planned.state)
      expect(
        next.routes.find((route) => route.from === 's-0' && route.to === 's-1')?.progress,
      ).toBe(8)
      expect(state.routes[0].progress).toBe(0)
    },
  )
  it('should block warp when a carried craft has not returned', () => {
    const initial = createGame({cause: 'flare', seed: 17})
    const state = {
      ...initial,
      crafts: initial.crafts.map((craft) => ({
        ...craft,
        planet: 'home-world',
        status: 'working' as const,
      })),
    }
    expect(queueOrder(state, {force: true, target: 's-1', type: 'warp'}).ok).toBe(false)
  })
  it(
    [
      'should keep energy finite and nonnegative over repeated home turns and lose the ',
      'abandoned home population',
    ].join(''),
    () => {
      let state = createGame({cause: 'flare', seed: 17})
      for (let turn = 0; turn < 9; turn += 1) {
        state = advanceTurn(state)
      }
      expect(state.energy).toBeGreaterThanOrEqual(0)
      expect(Number.isFinite(state.energy)).toBe(true)
      expect(state.planets.find((planet) => planet.id === 'home-world')?.population).toBe(0)
    },
  )
})
describe('sustainable journey', () => {
  it('should establish a supplied base before candidate B through ordinary player orders', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const departure = nearbySystem(initial, 's-1', 10)
    let state: GameState = {
      ...initial,
      location: {kind: 'orbit', planet: 'home-world', system: departure},
      origin: {planet: 'home-world', system: departure},
      planets: initial.planets.map((planet) =>
        planet.system === 's-0'
          ? {...planet, system: departure}
          : planet.id === 'talassa'
            ? {...planet, deposits: {...planet.deposits, 'energy-source': 200}, habitat: 0.9}
            : planet,
      ),
      routes: initial.routes.map((route) => ({
        ...route,
        from: route.from === 's-0' ? departure : route.from,
      })),
    }
    const order = (command: Parameters<typeof queueOrder>[1]) => {
      const result = queueOrder(state, command)
      expect(result.ok, `${JSON.stringify(command)}: ${result.ok ? '' : result.reason}`).toBe(true)
      if (result.ok) {
        state = result.state
      }
    }
    const turn = () => {
      state = advanceTurn(state)
    }
    order({
      amount: 60,
      direction: 'to-ship',
      planet: state.origin.planet,
      resource: 'metal',
      type: 'transfer',
    })
    order({
      amount: 20,
      direction: 'to-ship',
      planet: state.origin.planet,
      resource: 'energy-source',
      type: 'transfer',
    })
    order({module: 'battery', type: 'module'})
    order({amount: 20, target: 's-1', type: 'route'})
    turn()
    turn()
    expect(state.modules.battery).toBe(1)
    order({force: false, target: 's-1', type: 'warp'})
    turn()
    expect(state.location).toMatchObject({kind: 'orbit', system: 's-1'})
    if (state.event !== null) {
      order({choice: 'leave', type: 'respond'})
    }
    order({
      crafts: ['scout-1'],
      job: 'survey',
      partial: false,
      planet: 'talassa',
      sustainable: true,
      type: 'send',
    })
    order({
      crafts: ['miner-1'],
      job: 'metal',
      partial: false,
      planet: 'talassa',
      sustainable: true,
      type: 'send',
    })
    turn()
    turn()
    expect(state.planets.find((planet) => planet.id === 'talassa')?.surveyed).toBe(true)
    order({planet: 'talassa', population: 30, type: 'settle'})
    for (let index = 0; index < 2; index += 1) {
      order({facility: 'farm', planet: 'talassa', type: 'facility'})
      turn()
      turn()
    }
    order({enabled: false, module: 'reactor', type: 'toggle-module'})
    for (let index = 0; index < 5; index += 1) {
      turn()
    }
    expect(state.phase).toBe('journey')
    expect(state.encountered).not.toContain('s-2')
    expect(state.planets.find((planet) => planet.id === 'talassa')!.deposits.metal).toBeLessThan(
      150,
    )
  })
  it('should finish a legacy warp at the next turn even with no remaining energy', () => {
    const state: GameState = {
      ...createGame({cause: 'flare', seed: 17}),
      energy: 0,
      location: {from: 's-0', kind: 'warp', remaining: 2, surveyed: true, to: 's-1'},
    }
    const next = advanceTurn(state)
    expect(next.location).toMatchObject({kind: 'orbit', system: 's-1'})
    expect(next.armor).toBe(state.armor)
    expect(next.hull).toBe(state.hull)
  })
})
describe('ordinary navigation', () => {
  it('should spend only the remaining energy to arrive with an older larger allocation', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state: GameState = {
      ...initial,
      energy: 18,
      location: {
        allocation: 12,
        distance: 3,
        from: 'talassa',
        kind: 'cruise',
        system: 's-1',
        target: 'verna',
      },
    }
    const next = advanceTurn(state)
    expect(spendableEnergy(state)).toBe(15)
    expect(next.location).toEqual({kind: 'orbit', planet: 'verna', system: 's-1'})
    expect(next.energy).toBe(advanceTurn({...state, energy: 15, location: next.location}).energy)
  })
  it('should let the player change the ongoing per-turn energy allocation without a second travel charge', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {
      ...initial,
      location: {
        allocation: 12,
        distance: 40,
        from: 'talassa',
        kind: 'cruise' as const,
        system: 's-1' as const,
        target: 'verna',
      },
    }
    const planned = queueOrder(state, {amount: 4, planet: 'verna', type: 'move'})
    expect(planned.ok).toBe(true)
    if (!planned.ok) {
      return
    }
    const next = advanceTurn(planned.state)
    expect(next.location).toEqual({...state.location, allocation: 4, distance: 36})
    expect(state.location.distance).toBe(40)
  })
  it('should secure a route and reach a distant star within range through complete ordinary turn progression', () => {
    let state = createGame({cause: 'flare', seed: 731})
    const target = galaxyCatalog(state)
      .systems.filter((system) => warpReach(state, system.id).reachable)
      .reduce((furthest, system) =>
        systemDistance(state, 's-0', system.id) > systemDistance(state, 's-0', furthest.id)
          ? system
          : furthest,
      )
    expect(state.stars.some((star) => star.system === target.id)).toBe(false)
    const route = queueOrder(state, {amount: 20, target: target.id, type: 'route'})
    expect(route.ok).toBe(true)
    if (!route.ok) {
      return
    }
    state = advanceTurn(route.state)
    for (let turn = 0; turn < 8 && state.routeTask !== null; turn += 1) {
      state = advanceTurn(state)
    }
    expect(state.routeTask).toBeNull()
    expect(state.stars.some((star) => star.system === target.id)).toBe(false)
    const battery = queueOrder(state, {module: 'battery', type: 'module'})
    expect(battery.ok).toBe(true)
    if (battery.ok) {
      state = advanceTurn(advanceTurn(battery.state))
    }
    const warp = queueOrder(state, {force: false, target: target.id, type: 'warp'})
    expect(warp.ok).toBe(true)
    if (!warp.ok) {
      return
    }
    state = advanceTurn(warp.state)
    expect(state.location).toMatchObject({kind: 'orbit', system: target.id})
    expect(state.phase).not.toBe('lost')
    expect(state.planets.filter((planet) => planet.system === target.id)).toEqual(
      generateSystem(state.seed, target.id).planets,
    )
    expect(state.discoveries.find((entry) => entry.system === target.id)?.visited).toBe(true)
  })
})
