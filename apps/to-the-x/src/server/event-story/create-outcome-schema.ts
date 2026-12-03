import {z} from 'zod'
import {
  type EventChoice,
  outcomeTextSchema,
} from '../../experiments/event-composition/story-contract'
import type {OutcomeEffects} from '../../game/events/effect-contract'

export const createOutcomeSchema = (
  choices: readonly EventChoice[],
  kinds: readonly OutcomeEffects['kind'][],
) => {
  const results = z.strictObject(Object.fromEntries(kinds.map((kind) => [kind, outcomeTextSchema])))
  const branches = choices.filter((choice) => choice.id !== 'ignore')
  return z.strictObject({
    outcomes: z.strictObject(Object.fromEntries(branches.map((choice) => [choice.id, results]))),
  })
}
