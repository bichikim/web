import {systemName} from './presentation'
import type {GameState, StellarBody} from './types'
export interface StellarObject extends StellarBody {
  readonly id: string
  readonly name: string
  readonly system: string
  readonly eccentricity?: number
  readonly orbit?: number
}
export const stellarObjects = (
  state: Pick<GameState, 'seed' | 'galaxy' | 'stars'>,
  system: string,
): readonly StellarObject[] => {
  const star = state.stars.find((entry) => entry.system === system)
  return star === undefined
    ? []
    : [
        {...star, id: `star:${system}`, name: systemName(state, system), system},
        ...(star.companions ?? []).map((companion) => ({...companion, system})),
      ]
}
export const stellarSystemId = (selection: string) => selection.replace(/^star:/u, '').split(':')[0]
