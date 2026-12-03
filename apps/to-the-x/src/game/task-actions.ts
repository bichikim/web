import {taskProgress} from './task-progress'
import {isTaskPaused} from './is-task-paused'
import type {GameState, TaskAction} from './types'

export const taskActions = (state: GameState, id: string): readonly TaskAction[] => {
  if (state.phase === 'lost' || !taskProgress(state).some((task) => task.id === id)) {
    return []
  }
  if (id === 'travel' && state.location.kind === 'warp') {
    return ['abandon']
  }
  const toggle = isTaskPaused(state, id) ? 'resume' : 'pause'
  return state.crafts.some((craft) => id === `craft:${craft.id}:returning`)
    ? [toggle]
    : [toggle, 'abandon']
}
