import {z} from 'zod'
import {PLACES, TASKS, TRIGGERS} from '../catalog'
import {MAX_QUANTITY, MAX_SEED} from '../limits'
import {briefChoices} from './brief-choices'
import type {EventSetup, InvalidBrief} from './types'
import {ACTION_CHOICE_IDS} from '../story-contract'
import {completionKindSchema} from '../../../game/events/effect-contract'

const MAXIMUM_NAME = 80
const MAXIMUM_CHANCE = 99
const MAXIMUM_CHANGE = 1000
const MAXIMUM_TARGET = 100
const MAXIMUM_CHOICES = 5
const quantity = z.number().int().min(0).max(MAX_QUANTITY)
const chance = z.number().int().min(1).max(MAXIMUM_CHANCE).optional()
const selection = z
  .strictObject({
    amount: z.number().int().min(0).max(MAXIMUM_CHANGE),
    target: z.string().min(1).max(MAXIMUM_TARGET),
  })
  .nullable()
const MAXIMUM_EDITS = ACTION_CHOICE_IDS.length * completionKindSchema.options.length
const schema: z.ZodType<EventSetup> = z.strictObject({
  choiceCount: z.number().int().min(2).max(MAXIMUM_CHOICES),
  deadline: quantity.min(1).nullable(),
  failure: z.boolean(),
  failureChance: chance,
  locationName: z.string().trim().min(1).max(MAXIMUM_NAME).optional(),
  maximumGain: z.number().int().min(0).max(MAXIMUM_CHANGE),
  maximumLoss: z.number().int().min(0).max(MAXIMUM_CHANGE),
  minimumTurns: quantity,
  outcomeEdits: z
    .array(
      z.strictObject({
        choiceId: z.enum(ACTION_CHOICE_IDS),
        gain: selection,
        kind: completionKindSchema,
        loss: selection,
      }),
    )
    .max(MAXIMUM_EDITS)
    .refine(
      (edits) =>
        new Set(edits.map((edit) => `${edit.choiceId}:${edit.kind}`)).size === edits.length,
    )
    .optional(),
  partial: z.boolean(),
  partialChance: chance,
  place: z.enum(PLACES.map((entry) => entry.id)),
  rate: quantity.min(1),
  seed: z.number().int().min(0).max(MAX_SEED),
  task: z.enum(TASKS.map((entry) => entry.id)),
  trigger: z.enum(TRIGGERS.map((entry) => entry.id)),
  workload: quantity.min(1),
})
const fields = [
  'choiceCount',
  'deadline',
  'failure',
  'failureChance',
  'locationName',
  'maximumGain',
  'maximumLoss',
  'minimumTurns',
  'outcomeEdits',
  'partial',
  'partialChance',
  'place',
  'rate',
  'seed',
  'task',
  'trigger',
  'workload',
] as const

export const validateSetup = (
  input: unknown,
): {readonly ok: true; readonly draft: EventSetup} | InvalidBrief => {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    return {
      fields: fields.filter((field) =>
        parsed.error.issues.some((issue) => issue.path[0] === field),
      ),
      issues: ['input'],
      ok: false,
    }
  }
  const draft = parsed.data
  const choices = briefChoices(draft)
  if (choices.selection.trigger !== draft.trigger || choices.selection.task !== draft.task) {
    return {fields: ['place', 'trigger', 'task'], issues: ['compatibility'], ok: false}
  }
  const TOTAL_CHANCE = 100
  const DEFAULT_CHANCE = 25
  const failure = draft.failure ? (draft.failureChance ?? DEFAULT_CHANCE) : 0
  const partial = draft.partial ? (draft.partialChance ?? DEFAULT_CHANCE) : 0
  if (failure + partial >= TOTAL_CHANCE || (draft.partial && draft.maximumLoss === 0)) {
    return {fields: ['failureChance', 'partialChance', 'maximumLoss'], issues: ['input'], ok: false}
  }
  if (
    draft.deadline !== null &&
    Math.max(draft.minimumTurns, Math.ceil(draft.workload / draft.rate)) > draft.deadline
  ) {
    return {
      fields: ['deadline', 'minimumTurns', 'workload', 'rate'],
      issues: ['deadline'],
      ok: false,
    }
  }
  return {draft, ok: true}
}
