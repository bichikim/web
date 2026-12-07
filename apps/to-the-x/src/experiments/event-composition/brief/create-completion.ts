import type {EffectQuantity} from '../../../game/events/effect-contract'
import type {NarrativeChange} from '../../../game/events/outcome-ledger'
import type {OutcomeCompletion} from './types'

export const createCompletion = (
  quantities: readonly EffectQuantity[],
  changes: readonly NarrativeChange[],
): OutcomeCompletion => {
  const changed = new Map(changes.map((change) => [change.target, change.after]))
  const evidence = quantities
    .filter((quantity) => quantity.kind === 'resolution')
    .map((quantity) => {
      const after = changed.get(quantity.id)
      return {
        after: typeof after === 'number' ? after : quantity.value,
        before: quantity.value,
        required: quantity.maximum,
        target: quantity.id,
      }
    })
  return {
    evidence,
    scope: 'whole-task',
    status:
      evidence.length === 0
        ? 'untracked'
        : evidence.every((entry) => entry.after >= entry.required)
          ? 'complete'
          : 'incomplete',
  }
}
