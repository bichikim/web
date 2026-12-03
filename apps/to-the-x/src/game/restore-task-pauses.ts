import {isSharedTask} from './is-shared-task'
import {mothershipFleet} from './mothership-fleet'
import type {GameState} from './types'

export const isRetiredTrainingTask = (id: string): boolean =>
  id.startsWith('training:') && id !== 'training:ship'

const keepTask = (id: string): boolean => !isRetiredTrainingTask(id)

export const clearRetiredTrainingPauses = (state: GameState): GameState => ({
  ...state,
  fleet: state.fleet?.map((ship) => ({
    ...ship,
    pausedTasks: ship.pausedTasks.filter(keepTask),
  })),
  pausedTasks: state.pausedTasks.filter(keepTask),
  sharedPausedTasks: state.sharedPausedTasks.filter(keepTask),
})

/** Move legacy shared pauses to player scope; reject a union beyond the save limit. */
export const restoreTaskPauses = (input: GameState, maximum: number): GameState | null => {
  const state = clearRetiredTrainingPauses(input)
  const shared = [
    ...new Set([
      ...state.sharedPausedTasks,
      ...mothershipFleet(state).flatMap((ship) => ship.pausedTasks.filter(isSharedTask)),
    ]),
  ]
  if (shared.length > maximum) {
    return null
  }
  return {
    ...state,
    fleet: state.fleet?.map((ship) => ({
      ...ship,
      pausedTasks: ship.pausedTasks.filter((id) => !isSharedTask(id)),
    })),
    pausedTasks: state.pausedTasks.filter((id) => !isSharedTask(id)),
    sharedPausedTasks: shared,
  }
}
