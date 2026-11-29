import {systemDistance} from './generation/galaxy'
import type {GameState, Route, SystemId} from './types'
import {SETTINGS} from './settings/current'
/** Earned routes retain their progress; other coordinate pairs get a deterministic survey cost. */
export const routeBetween = (
  state: Pick<GameState, 'seed' | 'galaxy' | 'routes'>,
  from: SystemId,
  to: SystemId,
): Route | undefined => {
  const existing = state.routes.find(
    (route) => (route.from === from && route.to === to) || (route.to === from && route.from === to),
  )
  if (existing !== undefined) {
    return existing
  }
  const distance = systemDistance(state, from, to)
  return from === to || !Number.isFinite(distance)
    ? undefined
    : {
        from,
        progress: 0,
        required: Math.max(SETTINGS.operations.minimumRouteWork, Math.ceil(distance)),
        to,
      }
}
