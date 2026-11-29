import {createCompletion} from './create-completion'
import {applyOutcomeEffects} from '../../../game/events/apply-outcome-effects'
import {completionEffects} from '../../../game/events/completion-effects'
import {createOutcomeLedger} from '../../../game/events/outcome-ledger'
import type {EffectContext, EventEffect} from '../../../game/events/effect-contract'
import type {EffectSelection, EventSetup, OfferedOutcome, OutcomeEdit} from './types'

export interface EditOutcomeOptions {
  readonly context: EffectContext
  readonly edit?: OutcomeEdit
  readonly plan: OfferedOutcome
  readonly setup: EventSetup
}
const validSelection = (
  selection: EffectSelection | null,
  maximum: number,
  context: EffectContext,
): boolean => {
  if (selection === null) {
    return true
  }
  const target = context.world.quantities.find((entry) => entry.id === selection.target)
  return (
    target !== undefined &&
    target.kind !== 'resolution' &&
    Number.isInteger(selection.amount) &&
    selection.amount >= 0 &&
    selection.amount <= maximum
  )
}

export const editOutcome = (options: EditOutcomeOptions): OfferedOutcome | null => {
  const {context, edit, plan, setup} = options
  if (edit === undefined) {
    return plan
  }
  if (
    !validSelection(edit.gain, plan.kind === 'failure' ? 0 : setup.maximumGain, context) ||
    !validSelection(edit.loss, plan.kind === 'success' ? 0 : setup.maximumLoss, context)
  ) {
    return null
  }
  const selected = [
    ...(edit.gain === null || edit.gain.amount === 0
      ? []
      : [{delta: edit.gain.amount, kind: 'quantity' as const, target: edit.gain.target}]),
    ...(edit.loss === null || edit.loss.amount === 0
      ? []
      : [{delta: -edit.loss.amount, kind: 'quantity' as const, target: edit.loss.target}]),
  ]
  const effects: EventEffect[] = [...completionEffects(context, plan.kind), ...selected]
  const applied = applyOutcomeEffects({
    context,
    effects,
    kind: plan.kind,
    resolution: 'edited-outcome',
  })
  if (!applied.ok) {
    return null
  }
  const [ledger] = createOutcomeLedger(context, [{effects, kind: plan.kind}])
  const amounts = selected.map((effect) => {
    const target = context.world.quantities.find((entry) => entry.id === effect.target)!
    return {
      delta: effect.delta,
      maximumChange: Math.min(
        effect.delta > 0 ? setup.maximumGain : setup.maximumLoss,
        effect.delta > 0 ? target.maximum - target.value : target.value,
      ),
      name: target.name,
      target: target.id,
    }
  })
  return {
    ...plan,
    amounts,
    changes: ledger.changes,
    completion: createCompletion(context.world.quantities, ledger.changes),
    effects,
  }
}
