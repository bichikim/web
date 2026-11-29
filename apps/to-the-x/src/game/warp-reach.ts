import {BALANCE} from './balance'
import {systemDistance} from './generation/galaxy'
import {currentSystem} from './state'
import type {GameState, SystemId} from './types'

export interface WarpReach {
  /** Canonical physical distance in light-years. */
  readonly distance: number
  /** Mothership's maximum launch distance in light-years. */
  readonly maximum: number
  readonly reachable: boolean
  readonly fraction: number
}
/** Distance capability only; energy, route survey and docking are separate launch conditions. */
export const warpReach = (
  state: Pick<GameState, 'seed' | 'galaxy' | 'location' | 'upgrades'>,
  target: SystemId,
): WarpReach => {
  const origin = currentSystem(state)
  const maximum =
    BALANCE.warpRange * (state.upgrades.includes('navigation') ? BALANCE.navigationMultiplier : 1)
  const distance = origin === null ? Infinity : systemDistance(state, origin, target)
  const valid = origin !== null && origin !== target && Number.isFinite(distance)
  return {
    distance,
    fraction: valid && distance > 0 ? Math.min(1, maximum / distance) : 0,
    maximum,
    reachable: valid && distance <= maximum,
  }
}
