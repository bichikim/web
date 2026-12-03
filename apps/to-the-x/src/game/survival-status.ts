import {BALANCE} from './balance'
import {MIN_POPULATION} from './catalog'
import {forecastSurvival} from './forecast-survival'
import {totalPopulation} from './state'
import type {GameState} from './types'

export const survivalStatus = (state: GameState) => {
  const forecast = forecastSurvival(state)
  return {
    ...forecast,
    viable:
      forecast.eligible > 0 &&
      forecast.turns >= BALANCE.survivalRequiredTurns &&
      totalPopulation(state) >= MIN_POPULATION &&
      state.shortage === 0 &&
      state.location.kind === 'orbit',
  }
}
