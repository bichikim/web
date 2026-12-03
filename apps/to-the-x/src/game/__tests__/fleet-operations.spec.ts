import {generateMothershipName} from '../generation/mothership-name'
import {describe, expect, it} from 'vitest'
import {createReadyGame} from './fixtures/departure'
import {executeOrder, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {captureMothership, mothershipFleet, selectMothership} from '../mothership-fleet'
import {decodeSave, encodeSave} from '../save'
import {createCraft} from '../crafts'
import {availableResource, copyGame} from '../state'
import {MOTHERSHIP_BUILD} from '../departure'
const initial = createReadyGame({cause: 'flare', seed: 731})
describe('fleet construction and operation', () => {
  it('should build another named mothership using existing costs and preserve the original ship', () => {
    const start = executeOrder(initial, {type: 'mothership'})
    expect(start.ok).toBe(true)
    if (!start.ok) {
      throw new Error('Expected additional construction')
    }
    const next = start.state
    expect(availableResource(next, 'metal')).toBe(
      availableResource(initial, 'metal') - MOTHERSHIP_BUILD.cost.metal,
    )
    expect(next.mothership.kind).toBe('ready')
    expect(next.crafts).toEqual(initial.crafts)
    expect(next.fleet?.[0]).toMatchObject({
      mothership: {kind: 'building'},
      shipId: 'mothership-2',
      shipName: generateMothershipName(next.seed, 2),
    })
    expect(executeOrder(next, {type: 'mothership'})).toMatchObject({ok: false, reason: 'busy'})
    const completed = advanceTurn(advanceTurn(next))
    const second = selectMothership(completed, 'mothership-2')!
    expect(second.mothership.kind).toBe('ready')
    expect(second.population).toBe(0)
    expect(second.cargo.food).toBe(0)
    expect(second.crafts).toEqual([])
    expect(Object.entries(second.modules).filter(([, count]) => count > 0)).toEqual([
      ['reactor', 1],
      ['warp', 1],
    ])
    expect(decodeSave(encodeSave(completed))).toEqual(completed)
  })
  it('should reserve and execute an independently scoped order without moving the leader ship', () => {
    const state = executeOrder(initial, {type: 'mothership'})
    if (!state.ok) {
      throw new Error('Expected construction')
    }
    const built = advanceTurn(advanceTurn(state.state))
    const loading = executeOrder(built, {
      amount: 30,
      direction: 'to-ship',
      planet: built.origin.planet,
      resource: 'population',
      ship: 'mothership-2',
      type: 'transfer',
    })
    expect(loading.ok).toBe(true)
    if (!loading.ok) {
      throw new Error('Expected boarding')
    }
    expect(loading.state.population).toBe(built.population)
    expect(selectMothership(loading.state, 'mothership-2')!.population).toBe(30)
    const target = built.planets.find(
      (planet) => planet.system === built.origin.system && planet.id !== built.origin.planet,
    )!
    const queued = queueOrder(loading.state, {
      amount: 8,
      planet: target.id,
      ship: 'mothership-2',
      type: 'move',
    })
    expect(queued.ok).toBe(true)
    if (!queued.ok) {
      throw new Error('Expected scoped reservation')
    }
    const moved = advanceTurn(queued.state)
    expect(moved.location).toEqual(built.location)
    expect(selectMothership(moved, 'mothership-2')!.location).not.toEqual(built.location)
    expect(mothershipFleet(moved)).toHaveLength(2)
  })
  it('should advance colony stocks once per turn regardless of the number of empty motherships', () => {
    const start = executeOrder(initial, {type: 'mothership'})
    if (!start.ok) {
      throw new Error('Expected construction')
    }
    const single = advanceTurn({...start.state, fleet: []})
    const fleet = advanceTurn(start.state)
    expect(fleet.planets.map((planet) => planet.warehouse)).toEqual(
      single.planets.map((planet) => planet.warehouse),
    )
    expect(fleet.turn).toBe(single.turn)
  })
})

describe('shared fleet research', () => {
  it('should pause the player research project across every mothership', () => {
    const started = executeOrder(initial, {type: 'mothership'})
    if (!started.ok) {
      throw new Error('Expected ship construction')
    }
    const built = advanceTurn(advanceTurn(started.state))
    const active = {...built, research: {...built.research, active: 'navigation' as const}}
    const paused = executeOrder(active, {
      action: 'pause',
      task: 'research:navigation',
      type: 'task-control',
    })
    expect(paused.ok).toBe(true)
    if (!paused.ok) {
      throw new Error('Expected research pause')
    }
    expect(paused.state.sharedPausedTasks).toEqual(['research:navigation'])
    expect(paused.state.pausedTasks).toEqual([])
    expect(paused.state.fleet![0].pausedTasks).toEqual([])
    const next = advanceTurn(paused.state)
    expect(next.research.progress.navigation).toBe(paused.state.research.progress.navigation)
  })
})

it('should cap combined sustainable food harvesting at one planet regeneration per turn', () => {
  const state = copyGame(initial)
  const site = state.planets.find((planet) => planet.id === state.origin.planet)!
  site.colony = false
  site.naturalFood = undefined
  site.regeneration = 8
  site.deposits.food = 100
  state.energy = 24
  state.crafts = [
    {
      ...createCraft('first', 'first', 'miner'),
      allocation: 12,
      job: 'food',
      planet: site.id,
      status: 'working',
    },
  ]
  const next = advanceTurn({
    ...state,
    fleet: [
      {
        ...captureMothership(state),
        crafts: [{...state.crafts[0], id: 'second'}],
        shipId: 'second',
      },
    ],
  })
  expect(next.planets.find((planet) => planet.id === site.id)?.deposits.food).toBe(100)
})

it('should leave enough food to keep regeneration active when a sustained source nears its minimum', () => {
  const state = copyGame(initial)
  const site = state.planets.find((planet) => planet.id === state.origin.planet)!
  site.colony = false
  site.naturalFood = {capacity: 150, minimum: 90}
  site.regeneration = 8
  site.deposits.food = 91
  state.energy = 24
  state.crafts = [
    {
      ...createCraft('first', 'first', 'miner'),
      allocation: 12,
      job: 'food',
      planet: site.id,
      status: 'working',
    },
  ]
  const next = advanceTurn(state)
  expect(next.planets.find((planet) => planet.id === site.id)?.deposits.food).toBe(99)
})

it('should share the remaining sustainable yield near the ecological threshold across both ships', () => {
  const state = copyGame(initial)
  const site = state.planets.find((planet) => planet.id === state.origin.planet)!
  site.colony = false
  site.naturalFood = {capacity: 150, minimum: 90}
  site.regeneration = 8
  site.deposits.food = 95
  state.energy = 24
  state.crafts = [
    {
      ...createCraft('first', 'first', 'miner'),
      allocation: 4,
      job: 'food',
      planet: site.id,
      status: 'working',
    },
  ]
  const next = advanceTurn({
    ...state,
    fleet: [
      {
        ...captureMothership(state),
        crafts: [{...state.crafts[0], allocation: 12, id: 'second'}],
        shipId: 'second',
      },
    ],
  })
  expect(next.planets.find((planet) => planet.id === site.id)?.deposits.food).toBe(99)
})

it('should keep sustainable miners within their remaining allowance when sharing with unrestricted miners', () => {
  const state = copyGame(initial)
  const site = state.planets.find((planet) => planet.id === state.origin.planet)!
  site.colony = false
  site.naturalFood = {capacity: 150, minimum: 90}
  site.regeneration = 8
  site.deposits.food = 95
  state.energy = 24
  state.crafts = (
    [
      ['first', true],
      ['second', true],
      ['unrestricted', false],
    ] as const
  ).map(([id, sustainable]) => ({
    ...createCraft(id, id, 'miner'),
    allocation: sustainable ? 12 : 2,
    job: 'food',
    planet: site.id,
    status: 'working',
    sustainable,
  }))
  const next = advanceTurn(state)
  expect(next.planets.find((planet) => planet.id === site.id)?.deposits.food).toBe(99)
})
