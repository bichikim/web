import {POPULATION_SCALE} from '../../../game/core/population-scale'
import type {OfferedOutcome, PopulationContext, PopulationImpact, ResourceHolding} from './types'

export const createPopulationContext = (
  holdings: readonly ResourceHolding[],
  outcomes: readonly OfferedOutcome[],
): PopulationContext | null => {
  const populations = new Map(
    holdings
      .filter((holding) => holding.kind === 'population')
      .map((holding) => [holding.target, holding]),
  )
  if (populations.size === 0) {
    return null
  }
  const impacts: readonly PopulationImpact[] = outcomes.flatMap((outcome) =>
    outcome.changes.flatMap((change) => {
      const population = populations.get(change.target)
      if (
        population === undefined ||
        typeof change.before !== 'number' ||
        typeof change.after !== 'number' ||
        change.after === change.before
      ) {
        return []
      }
      const delta = change.after - change.before
      return [
        {
          after: change.after,
          before: change.before,
          choiceId: outcome.choiceId,
          delta,
          holder: population.holder,
          kind: outcome.kind,
          target: change.target,
          transition:
            delta > 0 ? ('addition-to-holder' as const) : ('loss-of-existing-members' as const),
        },
      ]
    }),
  )
  return {
    externalResidents: {membership: 'not-player-until-joined', presence: 'unspecified'},
    outcomes: impacts,
    scale: POPULATION_SCALE,
  }
}
