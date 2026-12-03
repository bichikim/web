/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {executeOrder, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {decodeSave, encodeSave} from '../save'
import {createReadyGame} from './fixtures/departure'
import {MOTHERSHIP_BUILD} from '../departure'
import {stationId} from '../orbital-station'
import {completeFastWork} from '../resolve-turn'

describe('home departure', () => {
  it('should build without allocating people or changing their professions', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = initial
    const queued = queueOrder(state, {type: 'mothership'})
    expect(queued.ok).toBe(true)
    if (queued.ok) {
      const built = advanceTurn(advanceTurn(queued.state))
      expect(built.mothership.kind).toBe('ready')
      expect(built.planets[0].population).toBe(state.planets[0].population)
      expect(built.planets[0].professions).toEqual(state.planets[0].professions)
    }
  })
  it('should begin on a populated home colony without a mothership or boarded resources', () => {
    const state = createGame({cause: 'flare', seed: 731})
    expect(state.mothership.kind).toBe('unbuilt')
    expect(state.population).toBe(0)
    expect(state.crafts).toEqual([])
    expect(Object.values(state.cargo).every((amount) => amount === 0)).toBe(true)
    expect(state.planets.find((planet) => planet.id === state.origin.planet)?.colony).toBe(true)
    expect(
      executeOrder(state, {
        amount: 60,
        direction: 'to-ship',
        planet: state.origin.planet,
        resource: 'population',
        type: 'transfer',
      }),
    ).toEqual({
      ok: false,
      reason: 'no-mothership',
    })
    expect(executeOrder(state, {force: true, target: 's-1', type: 'warp'}).ok).toBe(false)
  })
  it('should build at home over multiple turns before accepting people and supplies', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const queued = queueOrder(initial, {type: 'mothership'})
    expect(queued.ok).toBe(true)
    if (!queued.ok) {
      return
    }
    expect(queued.state.mothership.kind).toBe('unbuilt')
    const building = advanceTurn(queued.state)
    expect(building.mothership.kind).toBe('building')
    expect(building.crafts).toEqual([])
    expect(decodeSave(encodeSave(building))).toEqual(building)
    const ready = advanceTurn(building)
    expect(ready.mothership.kind).toBe('ready')
    expect(ready.population).toBe(0)
    expect(ready.crafts).toEqual([])
    expect(Object.entries(ready.modules).filter(([, count]) => count > 0)).toEqual([
      ['reactor', 1],
      ['warp', 1],
    ])
    expect(executeOrder(ready, {role: 'scout', type: 'craft'})).toMatchObject({
      ok: false,
      reason: 'capacity',
    })
    const legacy = JSON.parse(encodeSave(ready))
    delete legacy.modules.warp
    expect(decodeSave(JSON.stringify(legacy))?.modules.warp).toBe(1)
    expect(
      decodeSave(encodeSave({...ready, modules: {...ready.modules, warp: 0}}))?.modules.warp,
    ).toBe(0)
    expect(
      executeOrder(ready, {
        amount: 60,
        direction: 'to-ship',
        planet: ready.origin.planet,
        resource: 'population',
        type: 'transfer',
      }).ok,
    ).toBe(true)
    const additional = executeOrder(ready, {type: 'mothership'})
    expect(additional.ok).toBe(true)
    if (additional.ok) {
      expect(additional.state.fleet).toHaveLength(1)
    }
  })
  it('should require a shipyard for the first mothership', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const planets = initial.planets.map((planet) => ({...planet, buildings: []}))
    expect(queueOrder({...initial, planets}, {type: 'mothership'})).toEqual({
      ok: false,
      reason: 'unavailable',
    })
  })
  it('should build the first mothership at the starting orbital station', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const planet = state.origin.planet
    expect(executeOrder(state, {planet, type: 'mothership'})).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(executeOrder(state, {planet: `station:${planet}`, type: 'mothership'})).toMatchObject({
      ok: true,
      state: {mothership: {kind: 'building'}},
    })
  })
  it('should build a mothership in a remote yard using the local warehouse', () => {
    const initial = createReadyGame({cause: 'flare', seed: 731})
    const {planet, system} = initial.origin
    const location = {kind: 'orbit' as const, planet: 'talassa', system: 's-1' as const}
    const [home, ...others] = initial.planets
    const warehouse = {...home.warehouse, ...MOTHERSHIP_BUILD.cost}
    const state = {...initial, location, planets: [{...home, warehouse}, ...others]}
    const order = {planet: stationId(planet), type: 'mothership'} as const
    const started = executeOrder(state, order)
    expect(started.ok).toBe(true)
    if (!started.ok) {
      return
    }
    expect(started.state.cargo).toEqual(initial.cargo)
    expect(started.state.planets[0].warehouse.alloy).toBe(
      warehouse.alloy - MOTHERSHIP_BUILD.cost.alloy,
    )
    expect(executeOrder(started.state, order)).toEqual({ok: false, reason: 'busy'})
    const restored = decodeSave(encodeSave(started.state))!
    const completed = completeFastWork(restored)
    expect(completed.location).toEqual(location)
    expect(completed.fleet?.[0]).toMatchObject({
      location: {kind: 'orbit', planet, system},
      mothership: {kind: 'ready'},
    })
  })
  it('should restore the orbital station and finish legacy reserved construction', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const queued = queueOrder(state, {type: 'mothership'})
    expect(queued.ok).toBe(true)
    if (!queued.ok) {
      return
    }
    const building = advanceTurn(queued.state)
    const legacy = {
      ...building,
      planets: building.planets.map((planet) => ({...planet, orbitalStation: undefined})),
    }
    const restored = decodeSave(encodeSave(legacy))!
    expect(restored.planets[0].orbitalStation).toBe(true)
    expect(restored.mothership).toEqual(building.mothership)
    expect(advanceTurn(restored).mothership.kind).toBe('ready')
  })
  it('should reject ship construction in orbit around an unsettled planet', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const planets = initial.planets.map((planet) => ({...planet, colony: false}))
    expect(queueOrder({...initial, planets}, {type: 'mothership'})).toEqual({
      ok: false,
      reason: 'unavailable',
    })
  })
  it('should lose the home colony and unfinished project when the departure window is missed', () => {
    let state = createGame({cause: 'flare', seed: 731})
    for (let turn = 0; turn < state.homeDeadline; turn += 1) {
      state = advanceTurn(state)
    }
    expect(state.phase).toBe('lost')
    expect(state.population).toBe(0)
    expect(state.planets.find((planet) => planet.id === state.origin.planet)?.population).toBe(0)
  })
})
