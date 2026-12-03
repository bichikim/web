import {interruptWarp} from './interrupt-warp'
import {cruiseDistance} from './cruise-distance'
import {recurringEnergy} from './state'
import {taskActions} from './task-actions'
import {isSharedTask} from './is-shared-task'
import type {Failure, GameDraft, TaskAction} from './types'

const abandonGroundWork = (state: GameDraft, id: string): void => {
  const planet = state.planets.find((entry) =>
    entry.groundConstruction?.some((job) => job.id === id),
  )
  if (planet !== undefined) {
    planet.groundConstruction = planet.groundConstruction?.filter((job) => job.id !== id)
  }
}

const abandonTask = (state: GameDraft, id: string): void => {
  if (id === 'mothership') {
    state.mothership = {kind: 'unbuilt'}
  } else if (id === 'construction') {
    state.construction = null
  } else if (id.startsWith('production:')) {
    state.constructionJobs = state.constructionJobs?.filter((job) => job.id !== id)
  } else if (id.startsWith('ground-build:')) {
    abandonGroundWork(state, id)
  } else if (id === `research:${state.research.active}`) {
    state.research.active = null
  } else if (id === `route:${state.routeTask?.target}`) {
    state.routeTask = null
  } else if (id === 'travel') {
    const {location} = state
    if (location.kind === 'cruise') {
      const origin = state.planets.find((planet) => planet.id === location.from)
      const target = state.planets.find((planet) => planet.id === location.target)
      if (origin !== undefined && target !== undefined) {
        const distance = Math.max(0, cruiseDistance(origin, target) - location.distance)
        state.location =
          distance === 0
            ? {kind: 'orbit', planet: location.from, system: location.system}
            : {...location, distance, from: location.target, target: location.from}
      }
    } else {
      interruptWarp(state)
    }
  } else if (id === 'training:ship') {
    state.training = null
  } else {
    for (const craft of state.crafts) {
      if (id === `craft:${craft.id}:${craft.status}`) {
        craft.status = 'returning'
        craft.remaining = 1
      }
    }
  }
}
/** Mutates only the command draft; spent materials are never refunded. */
export const applyTaskControl = (
  state: GameDraft,
  id: string,
  action: TaskAction,
): Failure | null => {
  if (!taskActions(state, id).includes(action)) {
    return 'unavailable'
  }
  const key = isSharedTask(id) ? 'sharedPausedTasks' : 'pausedTasks'
  if (action === 'pause') {
    state[key].push(id)
  } else {
    state[key] = state[key].filter((task) => task !== id)
    if (action === 'resume') {
      if (key === 'pausedTasks' && recurringEnergy(state) > state.energy) {
        return 'no-energy'
      }
    } else {
      abandonTask(state, id)
    }
  }
  return null
}
