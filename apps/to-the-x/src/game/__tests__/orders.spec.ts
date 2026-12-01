/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame as createGame} from './fixtures/departure'
import {cancelOrder, executeOrder, projectOrders, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {decodeSave, encodeSave} from '../save'
const initial = createGame({cause: 'flare', seed: 731})
describe('queueOrder', () => {
  it('should require an operating shipyard in addition to hangar capacity', () => {
    const order = {role: 'scout', type: 'craft'} as const
    const hangarOnly = {...initial, modules: {...initial.modules, shipyard: 0}}
    const shipyardOnly = {...initial, modules: {...initial.modules, hangar: 0, shipyard: 1}}
    const both = {...initial, modules: {...initial.modules, shipyard: 1}}
    expect(executeOrder(hangarOnly, order)).toEqual({ok: false, reason: 'unavailable'})
    expect(executeOrder(shipyardOnly, order)).toEqual({ok: false, reason: 'capacity'})
    expect(executeOrder({...both, paused: [...both.paused, 'shipyard']}, order)).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    const result = executeOrder(both, order)
    expect(result.ok && result.state.constructionJobs?.[0]?.module).toBe('scout')
  })
  it('should pause craft work while the shipyard is stopped and dock the finished craft after resuming', () => {
    const ready = {...initial, modules: {...initial.modules, shipyard: 1}}
    const queued = queueOrder(ready, {role: 'scout', type: 'craft'})
    expect(queued.ok).toBe(true)
    if (!queued.ok) {
      return
    }
    const started = projectOrders(queued.state)
    const stalled = advanceTurn({...started, paused: [...started.paused, 'shipyard']})
    expect(stalled.constructionJobs?.[0]?.progress).toBe(0)
    expect(stalled.crafts).toHaveLength(ready.crafts.length)
    const toggle = executeOrder(stalled, {enabled: true, module: 'shipyard', type: 'toggle-module'})
    expect(toggle.ok).toBe(true)
    const resumed = advanceTurn(advanceTurn(advanceTurn(toggle.ok ? toggle.state : stalled)))
    expect(resumed.constructionJobs).toEqual([])
    expect(resumed.crafts.at(-1)).toMatchObject({role: 'scout', status: 'docked'})
  })
  it('should finish a craft already under construction in a save from before the shipyard', () => {
    const oldSave = JSON.parse(
      encodeSave({
        ...initial,
        construction: {module: 'miner', progress: 1, required: 10},
      }),
    )
    delete oldSave.modules.shipyard
    const restored = decodeSave(JSON.stringify(oldSave))!
    expect(restored.modules.shipyard).toBe(0)
    const completed = advanceTurn(restored)
    expect(completed.construction).toBeNull()
    expect(completed.crafts.at(-1)).toMatchObject({role: 'miner', status: 'docked'})
  })

  it('should reject repairing an undamaged mothership without consuming resources', () => {
    const state = {...initial, armor: 100, damaged: [], hull: 100}
    const before = structuredClone(state)
    expect(executeOrder(state, {type: 'repair'})).toEqual({ok: false, reason: 'completed'})
    expect(state).toEqual(before)
  })
  it('should reject restarting the research that is already active', () => {
    expect(
      executeOrder(
        {...initial, research: {...initial.research, active: 'navigation'}},
        {research: 'navigation', type: 'research'},
      ),
    ).toMatchObject({ok: false, reason: 'completed'})
  })
  it('should reject setting an unchanged birth policy', () => {
    expect(executeOrder(initial, {policy: initial.birthPolicy, type: 'birth'})).toMatchObject({
      ok: false,
      reason: 'completed',
    })
  })
  it('should reject priority changes for absent modules and the module already first', () => {
    const state = initial
    expect(
      executeOrder(
        {...state, modules: {...state.modules, cloning: 0}},
        {module: 'cloning', type: 'priority'},
      ),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(
      executeOrder({...state, priority: ['habitat']}, {module: 'habitat', type: 'priority'}),
    ).toEqual({ok: false, reason: 'completed'})
  })
  it('should reject remote surveys and missing exploration hardware at the engine boundary', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const order = {
      crafts: ['scout-1'],
      job: 'survey' as const,
      partial: false,
      sustainable: true,
      type: 'send' as const,
    }
    const remote = state.planets.find((planet) => planet.system !== state.origin.system)!
    expect(executeOrder(state, {...order, planet: remote.id})).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    const target = state.planets.find((planet) => planet.system === state.origin.system)!
    expect(
      executeOrder(
        {...state, modules: {...state.modules, exploration: 0}},
        {...order, planet: target.id},
      ),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(
      executeOrder(
        {...state, paused: [...state.paused, 'exploration']},
        {...order, planet: target.id},
      ),
    ).toEqual({ok: false, reason: 'unavailable'})
    const preview = queueOrder(state, {...order, planet: target.id})
    expect(preview.ok).toBe(true)
    expect(
      state.planets.find((planet) => planet.id === target.id)?.explorationRoll?.occurred,
    ).not.toBe(true)
  })

  it('should reject a mixed unavailable group atomically unless possible-only execution is requested', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const group = {
      crafts: ['scout-1', 'miner-1'],
      job: 'survey' as const,
      partial: false,
      planet: 'home-world',
      sustainable: true,
      type: 'send' as const,
    }
    expect(queueOrder(state, group)).toEqual({ok: false, reason: 'unavailable'})
    expect(state.crafts.every((craft) => craft.status === 'docked')).toBe(true)
    const result = queueOrder(state, {...group, partial: true})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    const projected = projectOrders(result.state)
    expect(projected.crafts.find((craft) => craft.id === 'scout-1')?.status).toBe('outbound')
    expect(projected.crafts.find((craft) => craft.id === 'miner-1')?.status).toBe('docked')
  })
  it('should preserve research progress and delay effects until completion when switching', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {...initial, modules: {...initial.modules, laboratory: 1}}
    const navigation = queueOrder(state, {research: 'navigation', type: 'research'})
    expect(navigation.ok).toBe(true)
    if (!navigation.ok) {
      return
    }
    const progressed = advanceTurn(navigation.state)
    const recycling = queueOrder(progressed, {research: 'recycling', type: 'research'})
    expect(recycling.ok).toBe(true)
    if (!recycling.ok) {
      return
    }
    const switched = advanceTurn(recycling.state)
    expect(switched.research.progress.navigation).toBe(progressed.research.progress.navigation)
    expect(switched.research.progress.recycling).toBeGreaterThan(0)
    expect(switched.upgrades).toEqual([])
  })
})

it('should reject additional paused orders at capacity and admit another after cancellation', () => {
  const almostFull = {
    ...initial,
    orders: Array.from({length: 15}, (_, index) => ({
      policy: index % 2 === 0 ? ('grow' as const) : ('maintain' as const),
      type: 'birth' as const,
    })),
  }
  const last = {policy: 'maintain', type: 'birth'} as const
  const full = queueOrder(almostFull, last)
  if (!full.ok) {
    throw new Error(full.reason)
  }
  expect(full.state.orders).toHaveLength(16)
  expect(queueOrder(full.state, {policy: 'grow', type: 'birth'})).toEqual({
    ok: false,
    reason: 'busy',
  })
  expect(queueOrder(cancelOrder(full.state, 15), last).ok).toBe(true)
})
