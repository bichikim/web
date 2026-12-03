import type {GameState} from './types'

export const homeRuptured = (state: GameState): boolean => {
  if (state.cause !== 'flare') {
    return false
  }
  const deadline = state.planets.find(({id}) => id === state.origin.planet)?.destroyAtTurn
  return deadline !== undefined && state.turn > deadline
}
