import {record} from './state'
import {systemName} from './presentation'
import {commanderMultiplier} from './commanders'
import {mothershipId} from './mothership-fleet'
import type {GameDraft} from './types'

export const advanceRoute = (state: GameDraft, fast = false) => {
  const {location} = state
  if (
    location.kind !== 'orbit' ||
    state.routeTask === null ||
    state.pausedTasks.includes(`route:${state.routeTask.target}`)
  ) {
    return
  }
  const task = state.routeTask
  const route = state.routes.find(
    (entry) =>
      (entry.from === location.system && entry.to === task.target) ||
      (entry.to === location.system && entry.from === task.target),
  )
  if (route === undefined) {
    state.routeTask = null
    return
  }
  const energy = Math.min(task.allocation, state.energy)
  state.energy -= energy
  const rate = commanderMultiplier(state, 'navigation', mothershipId(state), location.planet)
  route.progress =
    fast && energy > 0 ? route.required : Math.min(route.required, route.progress + energy * rate)
  if (route.progress >= route.required) {
    state.routeTask = null
    record(
      state,
      `워프 경로 확보 완료. ${systemName(state, task.target)}까지 관측 자료가 연결되었다.`,
      'discovery',
    )
  }
}
