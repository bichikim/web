import {BALANCE} from './balance'
import {forecastGroup} from './forecast-group'
import {supplyGroups} from './supply-groups'
import type {GameState} from './types'
export interface SurvivalForecast {
  readonly turns: number
  readonly limited: boolean
  readonly eligible: number
}
const CACHE = new WeakMap<GameState, SurvivalForecast>()
/** Evaluates each qualifying network separately; unrelated bases cannot supply or invalidate it. */
export const forecastSurvival = (state: GameState): SurvivalForecast => {
  const cached = CACHE.get(state)
  if (cached !== undefined) {
    return cached
  }
  let best: SurvivalForecast = {eligible: 0, limited: false, turns: 0}
  for (const group of supplyGroups(state)) {
    const forecast = forecastGroup(state, group)
    if (
      forecast.turns > best.turns ||
      (forecast.turns === best.turns && forecast.eligible > best.eligible)
    ) {
      best = forecast
    }
    if (best.turns >= BALANCE.survivalRequiredTurns) {
      CACHE.set(state, best)
      return best
    }
  }
  CACHE.set(state, best)
  return best
}
