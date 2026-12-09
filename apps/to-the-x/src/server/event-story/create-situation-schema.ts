import {z} from 'zod'
import {
  createChoicesSchema,
  createChoiceTextSchema,
  eventChoiceSchema,
  situationSchema,
  type SituationStory,
} from '../../experiments/event-composition/story-contract'
import type {NarrationFrame} from '../../experiments/event-composition/types'

export const createSituationSchema = (
  frames: readonly NarrationFrame[],
): z.ZodType<SituationStory> => {
  if (!frames.some((frame) => frame.commitment !== undefined)) {
    return situationSchema
  }
  const [action, ignore] = eventChoiceSchema.options
  const choices = frames.map((frame) =>
    action.extend({
      id: z.literal(action.shape.id.parse(frame.id)),
      text: createChoiceTextSchema(frame.commitment),
    }),
  )
  return situationSchema.extend({
    choices: createChoicesSchema(z.union([...choices, ignore]), frames.length + 1),
  })
}
