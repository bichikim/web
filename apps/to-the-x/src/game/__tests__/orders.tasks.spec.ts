/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {executeOrder, queueOrder} from '../orders'
import {resolveTurn} from '../resolve-turn'
import {decodeSave, encodeSave} from '../save'
import {availableResource, copyGame, spendableEnergy} from '../state'
import {taskActions} from '../task-actions'
import type {GameState, Order} from '../types'
import {createReadyGame} from './fixtures/departure'
import {cruiseDistance} from '../cruise-distance'
import {selectMothership} from '../mothership-fleet'
const initial = createGame({cause: 'flare', seed: 731})
const ready = createReadyGame({cause: 'flare', seed: 731})
const apply = (state: GameState, order: Order): GameState => {
  const result = executeOrder(state, order)
  if (!result.ok) {
    throw new Error(result.reason)
  }
  return result.state
}
const building = apply(initial, {type: 'mothership'})
describe('executeOrder task control', () => {
  it('should retain a shared research pause when a new mothership becomes the reference', () => {
    const state = copyGame(ready)
    state.research.active = 'navigation'
    const task = 'research:navigation'
    const paused = apply(state, {action: 'pause', task, type: 'task-control'})
    const built = apply(paused, {type: 'mothership'})
    const selected = selectMothership(built, 'mothership-2')!
    expect(selected.sharedPausedTasks).toEqual([task])
    expect(selected.pausedTasks).toEqual([])
    expect(selected.fleet?.every((ship) => ship.pausedTasks.length === 0)).toBe(true)
    const next = resolveTurn(selected).state
    expect(next.research.progress.navigation).toBe(0)
  })
  it('should stop crew training while its academy is switched off and continue after restart', () => {
    const state = copyGame(ready)
    state.modules.academy = 1
    state.training = {amount: 1, progress: 0, required: 3, source: 'worker', target: 'researcher'}
    const stopped = apply(state, {enabled: false, module: 'academy', type: 'toggle-module'})
    const next = resolveTurn(stopped).state
    expect(next.training?.progress).toBe(0)
    const resumed = apply(next, {enabled: true, module: 'academy', type: 'toggle-module'})
    expect(resolveTurn(resolveTurn(resumed).state).state.training?.progress).toBe(1)
  })
  it('should apply a queued pause at the turn boundary and release its work energy', () => {
    const result = queueOrder(building, {action: 'pause', task: 'mothership', type: 'task-control'})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error(result.reason)
    }
    expect(result.state.pausedTasks).toEqual([])
    const paused = resolveTurn(result.state).state
    expect(paused.mothership).toEqual(building.mothership)
    expect(paused.pausedTasks).toEqual(['mothership'])
    expect(spendableEnergy(paused)).toBe(paused.energy)
    expect(taskActions(paused, 'mothership')).toEqual(['resume', 'abandon'])
  })
  it('should persist paused progress and continue from it after resume', () => {
    const progressing = resolveTurn(building).state
    const paused = apply(progressing, {action: 'pause', task: 'mothership', type: 'task-control'})
    const restored = decodeSave(encodeSave(paused))!
    expect(restored.pausedTasks).toEqual(['mothership'])
    expect(resolveTurn(restored).state.mothership).toEqual(progressing.mothership)
    const resumed = apply(restored, {action: 'resume', task: 'mothership', type: 'task-control'})
    expect(resolveTurn(resumed).state.mothership.kind).toBe('ready')
  })
  it('should abandon construction without refunding spent materials', () => {
    const metal = availableResource(building, 'metal')
    const canceled = apply(building, {action: 'abandon', task: 'mothership', type: 'task-control'})
    expect(canceled.mothership.kind).toBe('unbuilt')
    expect(availableResource(canceled, 'metal')).toBe(metal)
    expect(taskActions(canceled, 'mothership')).toEqual([])
  })
  it('should stop each ongoing subsystem for the entire paused turn', () => {
    const state = copyGame(ready)
    state.construction = {module: 'storage', progress: 2, required: 100}
    state.research.active = 'navigation'
    state.routeTask = {allocation: 4, target: 's-1'}
    state.training = {amount: 1, progress: 0, required: 3, source: 'worker', target: 'researcher'}
    state.pausedTasks = ['construction', 'route:s-1', 'training:ship']
    state.sharedPausedTasks = ['research:navigation']
    const next = resolveTurn(state).state
    expect(next.construction).toEqual(state.construction)
    expect(next.research.progress).toEqual(state.research.progress)
    expect(next.routes).toEqual(state.routes)
    expect(next.training?.progress).toBe(0)
  })
  it('should preserve research and route progress when their current work is abandoned', () => {
    const state = {
      ...ready,
      research: {
        ...ready.research,
        active: 'navigation' as const,
        progress: {...ready.research.progress, navigation: 8},
      },
      routeTask: {allocation: 4, target: 's-1'},
    }
    const stopped = apply(
      apply(state, {action: 'abandon', task: 'research:navigation', type: 'task-control'}),
      {action: 'abandon', task: 'route:s-1', type: 'task-control'},
    )
    expect(stopped.research.active).toBeNull()
    expect(stopped.research.progress.navigation).toBe(8)
    expect(stopped.routeTask).toBeNull()
    expect(stopped.routes).toEqual(state.routes)
  })
  it('should pause gathering and recall an abandoned assignment without losing the craft or hold', () => {
    const state = copyGame(ready)
    const craft = state.crafts.find((entry) => entry.role === 'miner')!
    craft.status = 'working'
    craft.job = 'metal'
    craft.planet = 'talassa'
    craft.hold.metal = 3
    const task = `craft:${craft.id}:working`
    const paused = apply(state, {action: 'pause', task, type: 'task-control'})
    const next = resolveTurn(paused).state
    expect(next.crafts.find((entry) => entry.id === craft.id)?.hold.metal).toBe(3)
    const recalled = apply(next, {action: 'abandon', task, type: 'task-control'})
    expect(recalled.crafts.find((entry) => entry.id === craft.id)).toMatchObject({
      hold: {metal: 3},
      remaining: 1,
      status: 'returning',
    })
    expect(taskActions(recalled, `craft:${craft.id}:returning`)).toEqual(['pause'])
  })
  it('should pause ordinary travel but interrupt warp with the existing damage rules', () => {
    const cruise: GameState = {
      ...ready,
      location: {
        allocation: 4,
        distance: 20,
        from: 'talassa',
        kind: 'cruise',
        system: 's-1',
        target: 'verna',
      },
    }
    const paused = apply(cruise, {action: 'pause', task: 'travel', type: 'task-control'})
    expect(resolveTurn(paused).state.location).toEqual(cruise.location)
    const warp: GameState = {
      ...ready,
      location: {from: 's-0', kind: 'warp', remaining: 2, surveyed: true, to: 's-1'},
      random: 0,
    }
    expect(taskActions(warp, 'travel')).toEqual(['abandon'])
    expect(executeOrder(warp, {action: 'pause', task: 'travel', type: 'task-control'})).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    const interrupted = apply(warp, {action: 'abandon', task: 'travel', type: 'task-control'})
    expect(interrupted.location.kind).toBe('orbit')
    expect(interrupted.energy).toBe(0)
    expect(interrupted.hull).toBeLessThan(warp.hull)
  })
  it('should reject unknown tasks and invalid transitions without changing the input', () => {
    const snapshot = structuredClone(building)
    expect(
      executeOrder(building, {action: 'resume', task: 'mothership', type: 'task-control'}),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(
      executeOrder(building, {action: 'pause', task: 'missing', type: 'task-control'}),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(building).toEqual(snapshot)
  })
  it('should turn an abandoned cruise around without skipping the distance already traveled', () => {
    const from = ready.planets.find((planet) => planet.id === 'talassa')!
    const to = ready.planets.find((planet) => planet.id === 'verna')!
    const distance = cruiseDistance(from, to)
    const state: GameState = {
      ...ready,
      location: {
        allocation: 4,
        distance: distance - 5,
        from: from.id,
        kind: 'cruise',
        system: from.system,
        target: to.id,
      },
    }
    const turned = apply(state, {action: 'abandon', task: 'travel', type: 'task-control'})
    expect(turned.location).toMatchObject({
      distance: 5,
      from: to.id,
      kind: 'cruise',
      target: from.id,
    })
    expect(resolveTurn(turned).state.location).toMatchObject({
      distance: 1,
      kind: 'cruise',
      target: from.id,
    })
  })
  it('should abandon module work and training while keeping the existing workforce', () => {
    const state = copyGame(ready)
    state.construction = {module: 'storage', progress: 2, required: 100}
    state.training = {amount: 1, progress: 0, required: 3, source: 'worker', target: 'researcher'}
    const stopped = apply(
      apply(state, {action: 'abandon', task: 'construction', type: 'task-control'}),
      {action: 'abandon', task: 'training:ship', type: 'task-control'},
    )
    expect(stopped.construction).toBeNull()
    expect(stopped.training).toBeNull()
    expect(stopped.professions).toEqual(state.professions)
  })
})
