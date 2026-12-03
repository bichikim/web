import type {GameState} from './types'
export interface InfiniteEffectDuration {
  readonly kind: 'infinite'
}
export interface FiniteEffectDuration {
  readonly kind: 'finite'
  readonly remainingTurns: number
}
export type EffectDuration = InfiniteEffectDuration | FiniteEffectDuration
export const STATUS_EFFECTS = {
  'fear-of-extinction': {
    duration: {kind: 'infinite'},
    kind: 'debuff',
    name: '멸망의 공포',
    populationChangeMaximum: 0,
    removable: false,
  },
} as const
export type StatusEffectId = keyof typeof STATUS_EFFECTS
export interface AffectedPopulation {
  readonly statusEffects?: readonly StatusEffectId[]
}
/** Apply limits after all population growth and loss have been combined. */
export const populationChangeAfterEffects = (change: number, target: AffectedPopulation): number =>
  (target.statusEffects ?? []).reduce(
    (result, id) => Math.min(result, STATUS_EFFECTS[id].populationChangeMaximum),
    change,
  )
export const withExtinctionFear = <T extends AffectedPopulation>(target: T): T => ({
  ...target,
  statusEffects: [...new Set([...(target.statusEffects ?? []), 'fear-of-extinction' as const])],
})

/** Persist the permanent home effect even when importing an older save. */
export const restoreHomeEffects = <T extends Pick<GameState, 'origin' | 'planets'>>(
  state: T,
): T => ({
  ...state,
  planets: state.planets.map((planet) =>
    planet.id === state.origin.planet ? withExtinctionFear(planet) : planet,
  ),
})
