import {BALANCE} from '../../balance'
import {galaxyCatalog, systemDistance} from '../../generation/galaxy'
import type {GameState, SystemId} from '../../types'

/** Picks a real generated coordinate within the requested physical travel interval. */
export const nearbySystem = (
  state: GameState,
  from: SystemId = state.origin.system,
  minimum = 0,
  maximum = BALANCE.warpRange,
): SystemId => {
  const system = galaxyCatalog(state).systems.find((marker) => {
    const distance = systemDistance(state, from, marker.id)
    return marker.id !== from && distance > minimum && distance <= maximum
  })
  if (system === undefined) {
    throw new Error('No generated neighbor in the requested light-year interval')
  }
  return system.id
}
