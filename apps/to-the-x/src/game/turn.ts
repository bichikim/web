import {resolveTurn} from './resolve-turn'
import {MIN_POPULATION} from './catalog'
import {copyGame, record, totalPopulation} from './state'
import type {GameState} from './types'

export const advanceTurn = (input: GameState, calendar = false): GameState => {
  if (input.phase === 'lost') {
    return input
  }
  const resolved = resolveTurn(input, calendar)
  const next = copyGame(resolved.state)
  if (totalPopulation(next) < MIN_POPULATION) {
    next.phase = 'lost'
    record(next, '생존 인구가 모두 사라졌다.', 'warning')
  }
  return next
}
