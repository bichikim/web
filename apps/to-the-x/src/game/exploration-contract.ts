import {z} from 'zod'
import {
  completionKindSchema,
  effectContextSchema,
  eventEffectSchema,
} from './events/effect-contract'
import {ACTION_CHOICE_IDS, storySchema} from './events/story-contract'
import {EVENT_TASKS, playerContextSchema} from './events/player-context'
const MAXIMUM_IDENTIFIER = 100
const MAXIMUM_NAME = 80
const MAXIMUM_PLANS = 12
export const EXPLORATION_PATH = '/api/game/exploration/story'
export const explorationSchema = z.object({
  context: effectContextSchema,
  draw: z.number().min(0).lt(1),
  id: z.string().min(1).max(MAXIMUM_IDENTIFIER),
  method: z.enum(EVENT_TASKS),
  name: z.string().min(1).max(MAXIMUM_NAME),
  place: z.enum(['rocky', 'icy', 'gas-giant', 'asteroids']),
  planet: z.string().min(1),
  plans: z
    .array(
      z.object({
        choiceId: z.enum(ACTION_CHOICE_IDS),
        effects: z.array(eventEffectSchema),
        kind: completionKindSchema,
      }),
    )
    .max(MAXIMUM_PLANS),
  player: playerContextSchema,
  seed: z.number().int().nonnegative(),
  ship: z.string().min(1).optional(),
  state: z.discriminatedUnion('kind', [
    z.object({kind: z.literal('pending')}),
    z.object({kind: z.literal('ready'), story: storySchema}),
    z.object({
      acknowledged: z.boolean(),
      choiceId: z.string(),
      kind: z.literal('finished'),
      outcome: z.enum(['success', 'partial', 'failure', 'ignore']),
      story: storySchema,
    }),
  ]),
  system: z.string().min(1),
})
export type ExplorationEvent = z.infer<typeof explorationSchema>
