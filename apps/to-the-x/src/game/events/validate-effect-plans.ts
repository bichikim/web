import {applyOutcomeEffects} from './apply-outcome-effects'
import type {EffectContext, OutcomeEffects} from './effect-contract'

export const validateEffectPlans = (
  context: EffectContext,
  plans: readonly OutcomeEffects[],
  expected: readonly OutcomeEffects['kind'][],
): boolean =>
  plans.length === expected.length &&
  new Set(plans.map((plan) => plan.kind)).size === expected.length &&
  plans.every(
    (plan) =>
      expected.includes(plan.kind) &&
      applyOutcomeEffects({context, ...plan, resolution: 'validation'}).ok,
  )
