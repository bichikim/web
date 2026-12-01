import {z} from 'zod'
import {contextScoreSchema, eventPlayerSchema} from './player-context'
import {MAXIMUM_RESEARCH_LEVEL, MINIMUM_RESEARCH_LEVEL} from './research-scale'
import {ARTIFACT_IDS, eventArtifactSchema} from './event-artifacts'
import {
  completionKindSchema,
  type EffectContext,
  effectContextSchema,
  type EventEffect,
  eventEffectSchema,
  MAXIMUM_EFFECTS,
} from './effect-contract'
const MAXIMUM_CHOICE = 240
const MAXIMUM_STORY = 4000
const MAXIMUM_TITLE = 80
const MAXIMUM_OUTCOMES = 3
const FORBIDDEN_CHARACTERS = '\\u3040-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uff66-\\uff9f'
const HANGUL_CHARACTERS = '\\u1100-\\u11ff\\u3130-\\u318f\\uac00-\\ud7af'
const prose = (maximum: number) =>
  z
    .string()
    .min(1)
    .max(maximum)
    .regex(
      // Stop at the first Hangul character. The prefix cannot consume it.
      new RegExp(
        `^[^${FORBIDDEN_CHARACTERS}${HANGUL_CHARACTERS}]{0,${maximum - 1}}` +
          `[${HANGUL_CHARACTERS}][^${FORBIDDEN_CHARACTERS}]{0,${maximum - 1}}$`,
        'u',
      ),
    )

export const MINIMUM_ACTION_CHOICES = 1
export const ACTION_CHOICE_IDS = ['resolve-1', 'resolve-2', 'resolve-3', 'resolve-4'] as const
export const createChoiceTextSchema = (commitment?: string) =>
  commitment === undefined
    ? prose(MAXIMUM_CHOICE)
    : z
        .string()
        .min(1)
        .max(MAXIMUM_CHOICE)
        .regex(
          new RegExp(
            `^${RegExp.escape(commitment)}[^${FORBIDDEN_CHARACTERS}]{0,${MAXIMUM_CHOICE}}$`,
            'u',
          ),
        )
const actionChoiceSchema = z.strictObject({
  id: z.enum(ACTION_CHOICE_IDS),
  text: createChoiceTextSchema(),
})
const ignoreChoiceSchema = z.strictObject({
  id: z.literal('ignore'),
  text: createChoiceTextSchema(),
})
export const eventChoiceSchema = z.union([actionChoiceSchema, ignoreChoiceSchema])
export type EventChoice = z.infer<typeof eventChoiceSchema>
export const createChoicesSchema = (
  choice: z.ZodType<EventChoice>,
  maximum = ACTION_CHOICE_IDS.length + 1,
) =>
  z
    .array(choice)
    .min(MINIMUM_ACTION_CHOICES + 1)
    .max(maximum)
    .refine(
      (choices) =>
        choices.at(-1)?.id === 'ignore' &&
        new Set(choices.map((choice) => choice.id)).size === choices.length &&
        new Set(choices.map((choice) => choice.text.replace(/\s+/gu, ''))).size === choices.length,
    )
export const situationSchema = z.strictObject({
  choices: createChoicesSchema(eventChoiceSchema),
  story: prose(MAXIMUM_STORY),
  title: prose(MAXIMUM_TITLE),
})
export type SituationStory = z.infer<typeof situationSchema>
const MAXIMUM_FLOW = 600
export const outcomeFlowSchema = z.strictObject({
  action: createChoiceTextSchema(),
  attempt: prose(MAXIMUM_FLOW),
  change: prose(MAXIMUM_FLOW),
  impacts: z
    .array(
      z.strictObject({
        cause: prose(MAXIMUM_FLOW),
        incident: prose(MAXIMUM_FLOW).optional(),
        target: eventEffectSchema.options[0].shape.target,
      }),
    )
    .max(MAXIMUM_EFFECTS),
})
export type OutcomeFlow = z.infer<typeof outcomeFlowSchema>
const storedFlowSchema = z.union([
  outcomeFlowSchema,
  outcomeFlowSchema.omit({attempt: true}),
  outcomeFlowSchema.pick({action: true, change: true}).extend({result: prose(MAXIMUM_FLOW)}),
])
interface FlowOutcome {
  readonly choiceId: string
  readonly effects: readonly EventEffect[]
  readonly flow?: z.infer<typeof storedFlowSchema>
}
export const matchesOutcomeFlow = (
  outcome: FlowOutcome,
  action: string | undefined,
  context: EffectContext,
): boolean => {
  const {flow} = outcome
  if (flow === undefined) {
    return true
  }
  if (flow.action !== action) {
    return false
  }
  if (!('impacts' in flow)) {
    return true
  }
  const effects = outcome.effects.filter(
    (effect) =>
      !context.world.quantities.some(
        (target) => target.id === effect.target && target.kind === 'resolution',
      ),
  )
  return (
    flow.impacts.length === effects.length &&
    new Set(flow.impacts.map((impact) => impact.target)).size === effects.length &&
    effects.every((effect) => {
      const impact = flow.impacts.find((entry) => entry.target === effect.target)
      return (
        impact !== undefined &&
        (impact.incident === undefined ||
          (effect.kind === 'quantity' ? effect.delta < 0 : effect.value === null))
      )
    })
  )
}
export const outcomeTextSchema = z.strictObject({
  story: prose(MAXIMUM_STORY),
  title: prose(MAXIMUM_TITLE),
})
const outcomeSchema = outcomeTextSchema.extend({
  choiceId: z.enum(ACTION_CHOICE_IDS),
  kind: completionKindSchema,
})
export const outcomeStoriesSchema = z.strictObject({
  outcomes: z
    .array(outcomeSchema)
    .min(MINIMUM_ACTION_CHOICES)
    .max(MAXIMUM_OUTCOMES * ACTION_CHOICE_IDS.length)
    .refine(
      (outcomes) =>
        new Set(outcomes.map((outcome) => `${outcome.choiceId}:${outcome.kind}`)).size ===
        outcomes.length,
    ),
})
const MAXIMUM_PERCENT = 100
const MAXIMUM_LEVEL = MAXIMUM_RESEARCH_LEVEL
const chancesSchema = z.strictObject({
  failure: z.number().int().min(0).max(MAXIMUM_PERCENT),
  partial: z.number().int().min(0).max(MAXIMUM_PERCENT),
  success: z.number().int().min(0).max(MAXIMUM_PERCENT),
})
export const researchAdjustmentSchema = z.strictObject({
  base: chancesSchema,
  bonus: z.number().int().min(0).max(MAXIMUM_PERCENT),
  effective: chancesSchema,
  level: contextScoreSchema,
  maximumLevel: z.literal(MAXIMUM_RESEARCH_LEVEL),
  minimumLevel: z.literal(MINIMUM_RESEARCH_LEVEL),
  scale: z
    .array(
      z.strictObject({
        level: z.number().int().min(0).max(MAXIMUM_LEVEL),
        meaning: z.string().min(1),
      }),
    )
    .readonly(),
})
export const storySchema = situationSchema
  .extend({
    artifacts: z.array(eventArtifactSchema).max(ARTIFACT_IDS.length).optional(),
    context: effectContextSchema,
    id: z.string().min(1).optional(),
    outcomes: z
      .array(
        outcomeSchema.extend({
          effects: z.array(eventEffectSchema).max(MAXIMUM_EFFECTS),
          flow: storedFlowSchema.optional(),
        }),
      )
      .min(MINIMUM_ACTION_CHOICES)
      .max(MAXIMUM_OUTCOMES * ACTION_CHOICE_IDS.length),
    player: eventPlayerSchema.optional(),
    research: researchAdjustmentSchema.optional(),
  })
  .refine((story) => {
    const actions = story.choices.filter((choice) => choice.id !== 'ignore')
    const kinds = [...new Set(story.outcomes.map((outcome) => outcome.kind))]
    const keys = new Set(story.outcomes.map((outcome) => `${outcome.choiceId}:${outcome.kind}`))
    return (
      kinds.includes('success') &&
      keys.size === story.outcomes.length &&
      keys.size === actions.length * kinds.length &&
      story.outcomes.every((outcome) =>
        matchesOutcomeFlow(
          outcome,
          actions.find((action) => action.id === outcome.choiceId)?.text,
          story.context,
        ),
      ) &&
      actions.every((choice) => kinds.every((kind) => keys.has(`${choice.id}:${kind}`)))
    )
  })
export type OutcomeStory = z.infer<typeof storySchema>['outcomes'][number]
export type EventStory = z.infer<typeof storySchema>
export const storyResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({model: z.string().min(1), ok: z.literal(true), story: storySchema}),
  z.strictObject({
    code: z.enum(['input', 'configuration', 'provider', 'output', 'cancelled', 'timeout', 'busy']),
    ok: z.literal(false),
  }),
])
export type StoryResult = z.infer<typeof storyResultSchema>
