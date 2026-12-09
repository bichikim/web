import {createCompletion} from './create-completion'
import {createRandom} from '../../../game/generation/random'
import {completionEffects} from '../../../game/events/completion-effects'
import {createOutcomeLedger} from '../../../game/events/outcome-ledger'
import type {
  EffectContext,
  EffectQuantity,
  EventEffect,
  OutcomeEffects,
} from '../../../game/events/effect-contract'
import type {EffectAmount, EventSetup, OfferedOutcome} from './types'
import {ACTION_CHOICE_IDS} from '../story-contract'

interface QuantityOffer {
  readonly effect: EventEffect
  readonly amount: EffectAmount
}
const chooseQuantity = (
  context: EffectContext,
  maximum: number,
  options: {readonly direction: 'gain' | 'loss'; readonly excluded?: string},
  random: () => number,
): QuantityOffer | null => {
  const {direction, excluded} = options
  const targets = context.world.quantities.filter(
    (target) =>
      target.kind !== 'resolution' &&
      target.id !== excluded &&
      (direction === 'gain' ? target.value < target.maximum : target.value > 0),
  )
  if (maximum === 0 || targets.length === 0) {
    return null
  }
  const target: EffectQuantity = targets[Math.floor(random() * targets.length)]
  const bound = Math.min(
    maximum,
    direction === 'gain' ? target.maximum - target.value : target.value,
  )
  const delta = (1 + Math.floor(random() * bound)) * (direction === 'gain' ? 1 : -1)
  return {
    amount: {delta, maximumChange: bound, name: target.name, target: target.id},
    effect: {delta, kind: 'quantity', target: target.id},
  }
}

export const fixedOutcomes = (
  setup: EventSetup,
  context: EffectContext,
  kinds: readonly OutcomeEffects['kind'][],
): readonly OfferedOutcome[] => {
  const random = createRandom(setup.seed, 'event-brief-effects')
  return ACTION_CHOICE_IDS.slice(0, setup.choiceCount - 1).flatMap((choiceId) =>
    kinds.map((kind) => {
      const gain =
        kind === 'failure'
          ? null
          : chooseQuantity(context, setup.maximumGain, {direction: 'gain'}, random)
      const loss =
        kind === 'success'
          ? null
          : chooseQuantity(
              context,
              setup.maximumLoss,
              {direction: 'loss', excluded: gain?.amount.target},
              random,
            )
      const offers = [gain, loss].filter((offer) => offer !== null)
      const effects = [...completionEffects(context, kind), ...offers.map((offer) => offer.effect)]
      const [ledger] = createOutcomeLedger(context, [{effects, kind}])
      return {
        amounts: offers.map((offer) => offer.amount),
        changes: ledger.changes,
        choiceId,
        completion: createCompletion(context.world.quantities, ledger.changes),
        effects,
        kind,
      }
    }),
  )
}
