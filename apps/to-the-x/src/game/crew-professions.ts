import {BALANCE} from './balance'
import {operating} from './state'
import type {GameDraft, GameState, PopulationSource, Professions} from './types'
export const BOARDING = [
  {amount: 30, profession: 'crew'},
  {amount: 20, profession: 'worker'},
  {amount: 5, profession: 'researcher'},
] as const
export const COLONISTS = [
  {amount: 20, profession: 'worker'},
  {amount: 5, profession: 'researcher'},
] as const
export const legacyProfessions = (population: number): Professions => {
  const result = {crew: 0, researcher: 0, worker: 0}
  let remaining = population
  for (const entry of BOARDING) {
    result[entry.profession] = Math.min(remaining, entry.amount)
    remaining -= result[entry.profession]
  }
  return result
}
export const freeCrew = (
  state: Pick<GameState, 'population' | 'professions' | 'training'>,
  source: PopulationSource,
): number => {
  const count =
    source === 'population'
      ? state.population - Object.values(state.professions).reduce((sum, value) => sum + value, 0)
      : state.professions[source]
  return Math.max(0, count - (state.training?.source === source ? state.training.amount : 0))
}
export const normalizeCrew = (state: GameDraft): void => {
  const total = Object.values(state.professions).reduce((sum, value) => sum + value, 0)
  const ratio = total > 0 ? Math.min(1, state.population / total) : 0
  state.professions = {
    crew: state.professions.crew * ratio,
    researcher: state.professions.researcher * ratio,
    worker: state.professions.worker * ratio,
  }
  if (state.training !== null) {
    const reserved = state.training
    const available =
      reserved.source === 'population'
        ? state.population - Object.values(state.professions).reduce((sum, value) => sum + value, 0)
        : state.professions[reserved.source]
    reserved.amount = Math.min(reserved.amount, Math.max(0, available))
  }
}
export const trainCrew = (state: GameDraft, fast = false): void => {
  const {training} = state
  if (
    training === null ||
    state.pausedTasks.includes('training:ship') ||
    !operating(state, 'academy')
  ) {
    return
  }
  training.progress = fast ? training.required : training.progress + 1
  if (training.progress >= training.required) {
    if (training.source !== 'population') {
      state.professions[training.source] -= training.amount
    }
    state.professions[training.target] += training.amount
    state.training = null
  }
}
export const loseCrew = (state: GameDraft, amount: number): void => {
  const adults = Math.min(state.population, amount)
  state.population -= adults
  state.children = Math.max(0, state.children - (amount - adults))
  normalizeCrew(state)
}
