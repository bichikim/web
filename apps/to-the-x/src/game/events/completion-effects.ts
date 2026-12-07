import type {EffectContext, EventEffect, OutcomeEffects} from './effect-contract'

export const completionEffects = (
  context: EffectContext,
  kind: OutcomeEffects['kind'],
): readonly EventEffect[] =>
  kind === 'failure'
    ? []
    : context.world.quantities
        .filter((target) => target.kind === 'resolution' && target.value === 0)
        .map((target) => ({delta: 1, kind: 'quantity', target: target.id}))
