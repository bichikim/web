import {advanceBase} from './advance-base'
import {BALANCE} from './balance'
import {normalizeWorkforce} from './facility-workforce'
import type {Planet} from './types'

const CACHE = new WeakMap<Planet, number>()
/** Complete locally supported turns, capped at the configured forecast horizon. */
export const supplyHorizon = (planet: Planet): number => {
  const cached = CACHE.get(planet)
  if (cached !== undefined) {
    return cached
  }
  let current = normalizeWorkforce(planet)
  let turns = 0
  while (current.colony && current.population > 0 && turns < BALANCE.survivalForecastTurns) {
    const result = advanceBase(current)
    if (!result.supported) {
      CACHE.set(planet, turns)
      return turns
    }
    current = normalizeWorkforce(result.planet)
    turns += 1
  }
  CACHE.set(planet, turns)
  return turns
}
