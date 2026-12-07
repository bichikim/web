import {resolveTurn} from './resolve-turn'
import {taskProgress} from './task-progress'
import {taskName} from './presentation'
import {executeOrder} from './orders'
import {isTaskPaused} from './is-task-paused'
import type {GameState} from './types'
export interface ActiveTask {
  readonly id: string
  readonly name: string
  readonly blocks: readonly string[]
  readonly energy: number
  readonly remaining: number | null
  readonly paused: boolean
}
/** Estimates remaining work at the current rate using the same turn rules as play. */
export const activeTasks = (state: GameState): readonly ActiveTask[] => {
  if (state.phase === 'lost') {
    return []
  }
  const tasks = taskProgress(state)
  if (tasks.length === 0) {
    return []
  }
  const next = new Map(
    taskProgress(resolveTurn({...state, orders: []}).state).map((task) => [task.id, task]),
  )
  return tasks.map((task) => {
    const paused = isTaskPaused(state, task.id)
    const resumed = paused
      ? executeOrder(
          {...state, orders: []},
          {action: 'resume', task: task.id, type: 'task-control'},
        )
      : null
    const following = paused
      ? resumed?.ok
        ? taskProgress(resolveTurn(resumed.state).state).find((entry) => entry.id === task.id)
        : task
      : next.get(task.id)
    const rate = following === undefined ? 0 : following.progress - task.progress
    const name = taskName(state, task)
    return {
      blocks: name.split(' → '),
      energy: task.energy,
      id: task.id,
      name,
      paused,
      remaining:
        following === undefined
          ? 1
          : rate > 0
            ? Math.max(1, Math.ceil((task.required - task.progress) / rate))
            : null,
    }
  })
}
