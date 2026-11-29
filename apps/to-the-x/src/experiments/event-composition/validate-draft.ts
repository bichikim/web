import {z} from 'zod'
import {PLACES, PRESETS, TASKS, TRIGGERS} from './catalog'
import {MAX_QUANTITY, MAX_SEED} from './limits'
import {outcomeChances} from './outcome-chances'
import {eventChoices} from './event-choices'
import type {DraftValidation, EventDraft, ValidationProblem} from './types'
const quantity = z.number().int().min(0).max(MAX_QUANTITY)
const MAXIMUM_NAME = 80
const MAXIMUM_CHANCE = 99
const chance = z.number().int().min(1).max(MAXIMUM_CHANCE).optional()
const schema = z.strictObject({
  deadline: quantity.min(1).nullable(),
  failure: z.boolean(),
  failureChance: chance,
  locationName: z.string().trim().min(1).max(MAXIMUM_NAME).optional(),
  minimumTurns: quantity,
  partial: z.boolean(),
  partialChance: chance,
  place: z.enum(PLACES.map((entry) => entry.id)),
  preset: z.enum(PRESETS.map((entry) => entry.id)),
  rate: quantity.min(1),
  seed: z.number().int().min(0).max(MAX_SEED),
  task: z.enum(TASKS.map((entry) => entry.id)),
  trigger: z.enum(TRIGGERS.map((entry) => entry.id)),
  workload: quantity.min(1),
})
const fieldSchema = schema.keyof()
const deadlineProblems = (draft: EventDraft): readonly ValidationProblem[] => {
  const workTurns = Math.ceil(draft.workload / draft.rate)
  if (draft.deadline === null || Math.max(draft.minimumTurns, workTurns) <= draft.deadline) {
    return []
  }
  const minimum: readonly (keyof EventDraft)[] =
    draft.minimumTurns > draft.deadline ? ['minimumTurns'] : []
  const workload: readonly (keyof EventDraft)[] =
    workTurns > draft.deadline ? ['workload', 'rate'] : []
  return [{fields: ['deadline', ...minimum, ...workload], issue: 'deadline'}]
}
export const validateDraft = (input: unknown): DraftValidation => {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const fields = parsed.error.issues.flatMap((issue) => {
      const field = fieldSchema.safeParse(issue.path[0])
      return field.success ? [field.data] : []
    })
    return {fields: [...new Set(fields)], issues: ['input'], ok: false}
  }
  const draft = parsed.data
  const choices = eventChoices(draft)
  const mismatches = (['trigger', 'preset', 'task'] as const).filter(
    (field) => choices.selection[field] !== draft[field],
  )
  const compatibility: readonly ValidationProblem[] =
    mismatches.length === 0 ? [] : [{fields: ['place', ...mismatches], issue: 'compatibility'}]
  const probabilities: readonly ValidationProblem[] =
    outcomeChances(draft).success > 0
      ? []
      : [{fields: ['failureChance', 'partialChance'], issue: 'input'}]
  const problems = [...compatibility, ...deadlineProblems(draft), ...probabilities]
  return problems.length === 0
    ? {draft, ok: true}
    : {
        fields: [...new Set(problems.flatMap((problem) => problem.fields))],
        issues: [...new Set(problems.map((problem) => problem.issue))],
        ok: false,
      }
}
