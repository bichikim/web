/** @vitest-environment node */
import {expect, it} from 'vitest'
import {executeOrder, projectOrders, queueOrder} from '../orders'
import {createGame} from '../create'
import {taskProgress} from '../task-progress'
import {completeFastWork, resolveTurn} from '../resolve-turn'
import {decodeSave, encodeSave} from '../save'
import {FACILITIES} from '../catalog'
import {createReadyGame} from './fixtures/departure'
import {createSettlement} from './fixtures/settlement'
import type {GameState, Order} from '../types'

const initial = createReadyGame({cause: 'flare', seed: 731})
const ready = (shipyards: number) => ({
  ...initial,
  crafts: [],
  energy: 60,
  modules: {...initial.modules, shipyard: shipyards},
  sections: 4,
})
const queue = (state: GameState, order: Order): GameState => {
  const result = queueOrder(state, order)
  if (!result.ok) {
    throw new Error(result.reason)
  }
  return result.state
}

it('should reserve one hull per shipyard while allowing a separate module job', () => {
  const scout = {role: 'scout', type: 'craft'} as const
  const one = queue(ready(1), scout)
  expect(queueOrder(one, scout)).toEqual({ok: false, reason: 'busy'})
  const two = queue(queue(ready(2), scout), scout)
  const projected = projectOrders(queue(two, {module: 'solar', type: 'module'}))
  expect(taskProgress(projected).filter(({order}) => order.type === 'craft')).toHaveLength(2)
  expect(taskProgress(projected).filter(({order}) => order.type === 'module')).toHaveLength(1)
})

it('should restore independent work and advance a higher-level shipyard faster', () => {
  const state = {
    ...ready(2),
    location: {kind: 'orbit' as const, planet: 'home-inner', system: initial.origin.system},
    productionLevels: {shipyard: [1, 2]},
  }
  const queued = queue(queue(state, {role: 'scout', type: 'craft'}), {role: 'scout', type: 'craft'})
  const restored = decodeSave(encodeSave(projectOrders(queued)))!
  const jobs = taskProgress(restored).filter(({order}) => order.type === 'craft')
  expect(jobs).toHaveLength(2)
  const next = resolveTurn(restored).state
  expect(taskProgress(next).find(({id}) => id === jobs[0]?.id)?.progress).toBe(5)
  expect(taskProgress(next).some(({id}) => id === jobs[1]?.id)).toBe(false)
  expect(next.crafts).toHaveLength(1)
})

it('should release only the abandoned shipyard slot', () => {
  const scout = {role: 'scout', type: 'craft'} as const
  const started = projectOrders(queue(queue(ready(2), scout), scout))
  const jobs = taskProgress(started)
  const result = executeOrder(started, {action: 'abandon', task: jobs[0]!.id, type: 'task-control'})
  expect(result.ok && taskProgress(result.state).map(({id}) => id)).toEqual([jobs[1]?.id])
  expect(result.ok && queueOrder(result.state, scout).ok).toBe(true)
})

it('should run two ground jobs with twenty idle residents and preserve work after departure', () => {
  const {planet} = initial.origin
  const state = {
    ...initial,
    planets: initial.planets.map((entry) =>
      entry.id === planet
        ? {
            ...entry,
            population: Object.values(entry.professions).reduce((sum, number) => sum + number, 20),
            space: entry.space + 3,
          }
        : entry,
    ),
  }
  const farm = {facility: 'farm', planet, type: 'facility'} as const
  const two = queue(queue(state, farm), farm)
  expect(queueOrder(two, farm)).toEqual({ok: false, reason: 'busy'})
  const started = projectOrders(two)
  const moved = {
    ...started,
    location: {kind: 'orbit' as const, planet: 'home-inner', system: state.origin.system},
  }
  const restored = decodeSave(encodeSave(moved))!
  expect(restored.planets.find(({id}) => id === planet)?.groundConstruction).toHaveLength(2)
  const next = resolveTurn(restored).state
  const after = next.planets.find(({id}) => id === planet)!
  expect(after.groundConstruction?.map(({progress}) => progress)).toEqual([20, 20])
})

const readyGround = (state: GameState): GameState => ({
  ...state,
  planets: state.planets.map((planet) =>
    planet.id === state.origin.planet ? {...planet, population: 200} : planet,
  ),
})

it('should allow two motherships at two working ground shipyards and reject a third', () => {
  const {planet} = initial.origin
  const state = readyGround({
    ...initial,
    planets: initial.planets.map((entry) =>
      entry.id === planet
        ? {
            ...entry,
            buildings: [
              ...entry.buildings,
              {
                enabled: true,
                id: 'second-shipyard',
                kind: 'shipyard' as const,
                level: 2,
                staff: FACILITIES.shipyard.personnel,
              },
            ],
            professions: {
              ...entry.professions,
              worker: entry.professions.worker + FACILITIES.shipyard.personnel,
            },
            warehouse: {...entry.warehouse, alloy: 180, consumables: 100, metal: 700},
          }
        : entry,
    ),
  })
  const build = {type: 'mothership'} as const
  const two = queue(queue(state, build), build)
  expect(queueOrder(two, build)).toEqual({ok: false, reason: 'busy'})
  const next = resolveTurn(two).state
  expect(next.fleet?.map((ship) => ship.mothership.kind)).toEqual(['building', 'ready'])
})

it('should use one construction slot when improving a shipyard and apply the higher level when finished', () => {
  const state = ready(1)
  const upgrade = {module: 'shipyard', slot: 0, type: 'module'} as const
  const queued = queue(state, upgrade)
  expect(queueOrder(queued, {module: 'solar', type: 'module'})).toEqual({ok: false, reason: 'busy'})
  const next = resolveTurn(queued).state
  expect(next.modules.shipyard).toBe(1)
  expect(next.productionLevels?.shipyard).toEqual([2])
})

it('should share a ground shipyard between a mothership and a scout', () => {
  const ground = readyGround(ready(1))
  const planet = `station:${ground.origin.planet}`
  const scout = {planet, role: 'scout', type: 'craft'} as const
  const ordered = queue(ground, scout)
  expect(queueOrder(ordered, {planet, type: 'mothership'})).toEqual({ok: false, reason: 'busy'})
  expect(resolveTurn(ordered).state.crafts).toHaveLength(1)
})

it('should finish a station and install its shipyard through separate construction orders', () => {
  const state = createGame({cause: 'collapse', seed: 731})
  const [home, ...planets] = state.planets
  const station = `station:${home.id}`
  const prepared = {
    ...state,
    planets: [
      {
        ...home,
        buildings: home.buildings.filter(({kind}) => kind !== 'shipyard'),
        orbitalStation: undefined,
      },
      ...planets,
    ],
  }
  const build = {planet: home.id, type: 'station'} as const
  const started = resolveTurn(queue(prepared, build)).state
  expect(started.planets[0].orbitalStation).toBeUndefined()
  expect(started.planets[0].groundConstruction?.[0]).toMatchObject({kind: 'station', progress: 22})
  const completed = resolveTurn(decodeSave(encodeSave(started))!).state
  expect(completed.planets[0].orbitalStation).toBe(true)
  expect(
    executeOrder(completed, {facility: 'shipyard', planet: home.id, type: 'facility'}),
  ).toEqual({
    ok: false,
    reason: 'unavailable',
  })
  const install = {facility: 'shipyard', planet: station, type: 'facility'} as const
  const installed = resolveTurn(resolveTurn(queue(completed, install)).state).state
  const yard = installed.planets[0].buildings.find(({kind}) => kind === 'shipyard')!
  expect(yard.staff).toBe(FACILITIES.shipyard.personnel)
  expect(executeOrder(installed, {planet: station, type: 'mothership'}).ok).toBe(true)
})

it('should build a remote station from the colony stock even if the associated mothership is gone', () => {
  const state = createSettlement(200)
  const base = state.planets.find(({id}) => id === 'talassa')!
  const prepared = {
    ...state,
    location: {kind: 'orbit' as const, planet: state.origin.planet, system: state.origin.system},
    planets: state.planets.map((planet) =>
      planet.id === base.id
        ? {...planet, population: 40, warehouse: {...planet.warehouse, ...FACILITIES.shipyard.cost}}
        : planet,
    ),
  }
  const order = {planet: base.id, ship: 'retired-mothership', type: 'station'} as const
  const started = projectOrders(queue(prepared, order))
  expect(started.cargo).toEqual(prepared.cargo)
  expect(started.planets.find(({id}) => id === base.id)?.warehouse.metal).toBe(0)
  expect(completeFastWork(started).planets.find(({id}) => id === base.id)?.orbitalStation).toBe(
    true,
  )
})

it('should run station construction on local power before the first mothership is built', () => {
  const state = createGame({cause: 'collapse', seed: 731})
  const prepared = {
    ...state,
    energy: 0,
    planets: state.planets.map((planet) =>
      planet.id === state.origin.planet ? {...planet, orbitalStation: undefined} : planet,
    ),
  }
  const order = {planet: state.origin.planet, type: 'station'} as const
  const completed = completeFastWork(projectOrders(queue(prepared, order)))
  expect(completed.planets[0].orbitalStation).toBe(true)
  expect(completed.mothership.kind).toBe('unbuilt')
})

it('should share the onboard shipyard across motherships and scouts', () => {
  const state = readyGround(ready(1))
  const build = {fromShip: true, type: 'mothership'} as const
  const ordered = queue(state, build)
  expect(queueOrder(ordered, {role: 'scout', type: 'craft'})).toEqual({ok: false, reason: 'busy'})
  const first = resolveTurn(ordered).state
  expect(first.fleet).toEqual([])
  const next = resolveTurn(first).state
  expect(next.fleet).toHaveLength(1)
  expect(next.fleet?.[0]).toMatchObject({
    location: state.location,
    modules: {'construction-yard': 0},
    mothership: {kind: 'ready'},
  })
})

it('should reserve one shared hangar berth for a scout being built on a planet', () => {
  const state = readyGround(ready(1))
  const planet = `station:${state.origin.planet}`
  const loaded = {...state, crafts: initial.crafts}
  const ordered = queue(loaded, {planet, role: 'scout', type: 'craft'})
  expect(queueOrder(ordered, {role: 'miner', type: 'craft'})).toEqual({
    ok: false,
    reason: 'capacity',
  })
  const restored = decodeSave(encodeSave(projectOrders(ordered)))!
  expect(queueOrder(restored, {role: 'miner', type: 'craft'})).toEqual({
    ok: false,
    reason: 'capacity',
  })
  expect(resolveTurn(restored).state.crafts).toHaveLength(3)
})

it('should use both available ground shipyards before the first mothership finishes', () => {
  const base = createGame({cause: 'flare', seed: 731})
  const state = {
    ...base,
    planets: base.planets.map((planet) =>
      planet.id === base.origin.planet
        ? {
            ...planet,
            buildings: [
              ...planet.buildings,
              {
                enabled: true,
                id: 'second-shipyard',
                kind: 'shipyard' as const,
                level: 1,
                staff: FACILITIES.shipyard.personnel,
              },
            ],
            professions: {
              ...planet.professions,
              worker: planet.professions.worker + FACILITIES.shipyard.personnel,
            },
          }
        : planet,
    ),
  }
  const order = {planet: `station:${state.origin.planet}`, type: 'mothership'} as const
  const queued = queue(queue(state, order), order)
  expect(queueOrder(queued, order)).toEqual({ok: false, reason: 'busy'})
  const completed = resolveTurn(resolveTurn(queued).state).state
  expect(completed.mothership.kind).toBe('ready')
  expect(completed.fleet?.[0]?.mothership.kind).toBe('ready')
})

it('should restore the starter facilities on a pre-production save', () => {
  const state = {
    ...initial,
    modules: {...initial.modules, 'construction-yard': 0},
    planets: initial.planets.map((planet) => ({
      ...planet,
      buildings: planet.buildings.filter(
        ({kind}) => kind !== 'construction-yard' && kind !== 'shipyard',
      ),
    })),
    version: 4,
  }
  const restored = decodeSave(JSON.stringify(state))!
  expect(restored.modules['construction-yard']).toBe(0)
  expect(
    restored.planets.find(({id}) => id === state.origin.planet)?.buildings.map(({kind}) => kind),
  ).toContain('shipyard')
  expect(restored.planets.flatMap(({buildings}) => buildings.map(({kind}) => kind))).not.toContain(
    'construction-yard',
  )
})
