import {z} from 'zod'
import {
  createChoiceTextSchema,
  outcomeTextSchema,
  situationSchema,
} from '../../experiments/event-composition/story-contract'
import type {StoryBrief} from '../../experiments/event-composition/brief/types'

export const createSchema = (brief: StoryBrief) => {
  const ids = [...brief.choiceRules.actionIds, brief.choiceRules.ignoreId]
  return z.strictObject({
    choices: z
      .array(z.strictObject({id: z.enum(ids), text: createChoiceTextSchema()}))
      .length(ids.length)
      .refine((choices) => choices.every((choice, index) => choice.id === ids[index])),
    outcomes: z
      .array(
        outcomeTextSchema.extend({
          choiceId: z.enum(brief.choiceRules.actionIds),
          kind: z.enum(brief.outcomes.map((entry) => entry.kind)),
        }),
      )
      .length(brief.outcomes.length)
      .refine(
        (outcomes) =>
          new Set(outcomes.map((entry) => `${entry.choiceId}:${entry.kind}`)).size ===
            brief.outcomes.length &&
          brief.outcomes.every((plan) =>
            outcomes.some((entry) => entry.choiceId === plan.choiceId && entry.kind === plan.kind),
          ),
      ),
    story: situationSchema.shape.story,
    title: situationSchema.shape.title,
  })
}
