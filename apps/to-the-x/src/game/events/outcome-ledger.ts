import {applyOutcomeEffects} from './apply-outcome-effects'
import type {EffectChange, EffectContext, EffectQuantity, OutcomeEffects} from './effect-contract'

export interface NarrativeChange extends EffectChange {
  readonly operation: 'discover' | 'revise' | 'erase' | 'gain' | 'incident-loss' | 'resolve'
  readonly targetKind: EffectQuantity['kind'] | 'information'
}
export interface OutcomeLedger {
  readonly kind: OutcomeEffects['kind']
  readonly changes: readonly NarrativeChange[]
  readonly informationOnly: boolean
  readonly revealedFacts: readonly string[]
  readonly unchangedKinds: readonly EffectQuantity['kind'][]
}
const operation = (change: EffectChange): NarrativeChange['operation'] => {
  if (typeof change.before === 'number' && typeof change.after === 'number') {
    return change.after > change.before ? 'gain' : 'incident-loss'
  }
  return change.after === null ? 'erase' : change.before === null ? 'discover' : 'revise'
}
export const createOutcomeLedger = (
  context: EffectContext,
  plans: readonly OutcomeEffects[],
): readonly OutcomeLedger[] =>
  plans.map((plan) => {
    const applied = applyOutcomeEffects({
      context,
      effects: plan.effects,
      kind: plan.kind,
      resolution: `narration:${plan.kind}`,
    })
    if (!applied.ok) {
      throw new Error(`Cannot narrate unvalidated effects: ${applied.code}`)
    }
    const changes: NarrativeChange[] = applied.changes.map((change) => ({
      ...change,
      operation: context.world.quantities.some(
        (target) => target.id === change.target && target.kind === 'resolution',
      )
        ? 'resolve'
        : operation(change),
      targetKind:
        context.world.quantities.find((target) => target.id === change.target)?.kind ??
        'information',
    }))
    const changedKinds = new Set(changes.map((change) => change.targetKind))
    return {
      changes,
      informationOnly:
        changes.length > 0 && changes.every((change) => change.targetKind === 'information'),
      kind: plan.kind,
      revealedFacts: changes.flatMap((change) =>
        change.targetKind === 'information' && typeof change.after === 'string'
          ? [change.after]
          : [],
      ),
      unchangedKinds: [...new Set(context.world.quantities.map((target) => target.kind))].filter(
        (kind) => !changedKinds.has(kind),
      ),
    }
  })
