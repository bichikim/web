import {z} from 'zod'
import {
  outcomeFlowSchema,
  type SituationStory,
} from '../../experiments/event-composition/story-contract'
import {completionEffects} from '../../game/events/completion-effects'
import {
  type EffectContext,
  eventEffectSchema,
  type OutcomeEffects,
} from '../../game/events/effect-contract'

const effectChoices = (
  context: EffectContext,
  budget: number,
  direction: 'gain' | 'loss',
  facts: readonly [string, ...string[]],
) => {
  const circumstances = direction === 'loss' ? {incident: outcomeFlowSchema.shape.change} : {}
  const quantities = context.world.quantities.flatMap((target) => {
    if (target.kind === 'resolution') {
      return []
    }
    const available = direction === 'gain' ? target.maximum - target.value : target.value
    const amount = Math.min(available, Math.floor(budget / target.unitValue))
    return amount < 1
      ? []
      : [
          eventEffectSchema.options[0].extend({
            ...circumstances,
            cause: outcomeFlowSchema.shape.change,
            delta:
              direction === 'gain'
                ? z.number().int().min(1).max(amount)
                : z.number().int().min(-amount).max(-1),
            target: z.literal(target.id),
          }),
        ]
  })
  const information = context.world.information.flatMap((target) => {
    const available =
      direction === 'gain'
        ? target.value === null
        : target.value !== null && target.lossRisk !== undefined
    if (target.unitValue > budget || !available) {
      return []
    }
    return [
      eventEffectSchema.options[1].extend({
        ...circumstances,
        cause: outcomeFlowSchema.shape.change,
        target: z.literal(target.id),
        value: direction === 'gain' ? z.enum(facts) : z.null(),
      }),
    ]
  })
  return z.union([...quantities, ...information])
}
export const createEffectSchema = (
  context: EffectContext,
  expected: readonly OutcomeEffects['kind'][],
  choices: SituationStory['choices'],
  facts: readonly [string, ...string[]],
) => {
  const variants = expected.map((kind) => {
    const required = completionEffects(context, kind)
    const budget = {...context.limits[kind], gain: context.limits[kind].gain - required.length}
    return [
      kind,
      z.strictObject({
        flow: outcomeFlowSchema.pick({attempt: true, change: true}),
        gain:
          kind === 'failure'
            ? z.null()
            : required.length > 0
              ? effectChoices(context, budget.gain, 'gain', facts).nullable()
              : effectChoices(context, budget.gain, 'gain', facts),
        loss:
          kind === 'success'
            ? z.null()
            : kind === 'failure'
              ? effectChoices(context, budget.loss, 'loss', facts).nullable()
              : effectChoices(context, budget.loss, 'loss', facts),
      }),
    ] as const
  })
  const outcomes = z.strictObject(Object.fromEntries(variants))
  return z.strictObject({
    outcomes: z.strictObject(
      Object.fromEntries(
        choices.filter((choice) => choice.id !== 'ignore').map((choice) => [choice.id, outcomes]),
      ),
    ),
  })
}
