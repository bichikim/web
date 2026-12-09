import {isSharedTask} from './is-shared-task'
import type {GameState} from './types'

export const isTaskPaused = (
  state: Pick<GameState, 'sharedPausedTasks' | 'pausedTasks'>,
  id: string,
): boolean => (isSharedTask(id) ? state.sharedPausedTasks : state.pausedTasks).includes(id)
