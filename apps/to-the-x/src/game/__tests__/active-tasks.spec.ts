/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {activeTasks} from '../active-tasks'
import {createGame} from '../create'
import {executeOrder} from '../orders'
import {advanceTurn} from '../turn'
import {copyGame} from '../state'
import type {GameState} from '../types'
import {createReadyGame} from './fixtures/departure'
import {captureMothership} from '../mothership-fleet'
import {stationName} from '../orbital-station'
const initial = createGame({cause: 'flare', seed: 731})
const ready = createReadyGame({cause: 'flare', seed: 731})
const started = executeOrder(initial, {type: 'mothership'})
if (!started.ok) {
  throw new Error('Construction fixture rejected')
}
const building = started.state
describe('activeTasks', () => {
  it('should estimate paused player research using all ships when it resumes', () => {
    const state = copyGame(ready)
    state.research.active = 'navigation'
    state.research.progress.navigation = 0
    state.modules.laboratory = 1
    state.modules.solar = 10
    state.disabled = []
    const fleet = {
      ...state,
      fleet: [
        {...captureMothership(state), crafts: [], shipId: 'mothership-2', shipName: '모함 2'},
      ],
    }
    const expected = activeTasks(fleet).find((task) => task.id === 'research:navigation')!.remaining
    const paused = executeOrder(fleet, {
      action: 'pause',
      task: 'research:navigation',
      type: 'task-control',
    })
    if (!paused.ok) {
      throw new Error(paused.reason)
    }
    expect(
      activeTasks(paused.state).find((task) => task.id === 'research:navigation')!.remaining,
    ).toBe(expected)
    expect(paused.state.sharedPausedTasks).toEqual(['research:navigation'])
    expect(paused.state.fleet![0].pausedTasks).toEqual([])
  })
  it('should retain construction after a turn and remove it only on completion without mutating the snapshot', () => {
    const state = advanceTurn(building)
    const before = structuredClone(state)
    expect(activeTasks(state)).toEqual([
      expect.objectContaining({
        energy: 4,
        name: `${state.shipName} 건조 → ${stationName(state.planets[0])}`,
        remaining: 1,
      }),
    ])
    expect(state).toEqual(before)
    expect(activeTasks(advanceTurn(state))).toEqual([])
  })
  it('should show stalled construction when a colony can no longer host the project', () => {
    const stopped = {
      ...building,
      planets: building.planets.map((planet) =>
        planet.id === building.origin.planet ? {...planet, colony: false} : planet,
      ),
    }
    expect(activeTasks(building)[0].remaining).toBe(2)
    expect(activeTasks(stopped)[0].remaining).toBeNull()
  })
  it('should calculate research from actual powered laboratories', () => {
    const state = copyGame(initial)
    state.research.active = 'navigation'
    state.research.progress.navigation = 5
    expect(activeTasks(state)).toEqual([
      expect.objectContaining({name: '항법 효율화 연구', remaining: 7}),
    ])
  })
  it('should include route work, prepaid warp and ordinary navigation with their current rates', () => {
    expect(activeTasks({...ready, routeTask: {allocation: 8, target: 's-1'}})).toContainEqual(
      expect.objectContaining({energy: 8, id: 'route:s-1', remaining: 3}),
    )
    expect(
      activeTasks({
        ...ready,
        location: {from: 's-0', kind: 'warp', remaining: 1, surveyed: true, to: 's-1'},
      }),
    ).toContainEqual(expect.objectContaining({energy: 0, id: 'travel', remaining: 1}))
    const location = {
      allocation: 8,
      distance: 40,
      from: 'talassa',
      kind: 'cruise' as const,
      system: 's-1',
      target: 'verna',
    }
    expect(activeTasks({...ready, location, upgrades: ['navigation']})).toContainEqual(
      expect.objectContaining({id: 'travel', remaining: 4}),
    )
  })
  it('should keep gathering craft visible through harvesting and return, then remove docked craft', () => {
    let state: GameState = {
      ...ready,
      crafts: ready.crafts.map((craft) =>
        craft.role === 'miner'
          ? {
              ...craft,
              allocation: 8,
              job: 'metal' as const,
              planet: 'talassa',
              status: 'working' as const,
            }
          : craft,
      ),
      location: {kind: 'orbit' as const, planet: 'talassa', system: 's-1'},
    }
    expect(activeTasks(state)).toContainEqual(
      expect.objectContaining({energy: 8, id: 'craft:miner-1:working', remaining: null}),
    )
    for (let turn = 0; turn < 6; turn += 1) {
      state = advanceTurn(state)
    }
    const recall = executeOrder(state, {craft: 'miner-1', type: 'return'})
    expect(recall.ok).toBe(true)
    if (!recall.ok) {
      return
    }
    expect(activeTasks(recall.state)).toContainEqual(
      expect.objectContaining({energy: 4, id: 'craft:miner-1:returning', remaining: 1}),
    )
    state = advanceTurn(recall.state)
    expect(activeTasks(state).some((task) => task.id.startsWith('craft:miner-1:'))).toBe(false)
  })
})
