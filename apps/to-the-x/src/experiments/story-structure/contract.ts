import {z} from 'zod'
import type {StoryStructure} from './types'

const MAXIMUM_TEXT = 2000
const MAXIMUM_QUANTITY = 1000
const MAXIMUM_EFFECTS = 10
const MAXIMUM_TURNS = 100
const textSchema = z.string().max(MAXIMUM_TEXT).regex(/\S/u)
const effectsSchema = z
  .array(
    z.strictObject({
      delta: z
        .number()
        .int()
        .min(-MAXIMUM_QUANTITY)
        .max(MAXIMUM_QUANTITY)
        .refine((value) => value !== 0),
      target: z.enum([
        'population',
        'energy',
        'metal',
        'consumables',
        'research',
        'crewExperience',
        'shuttle',
      ]),
    }),
  )
  .max(MAXIMUM_EFFECTS)

const outcomeSchema = z.strictObject({
  effects: effectsSchema.optional(),
  result: textSchema,
})

const choiceSchema = z.strictObject({
  action: textSchema,
  cost: z
    .strictObject({
      energy: z.number().int().min(0).max(MAXIMUM_QUANTITY),
      timing: z.enum(['once', 'per-turn']),
      turns: z.number().int().min(0).max(MAXIMUM_TURNS),
    })
    .optional(),
  failure: outcomeSchema.optional(),
  id: z.enum(['A', 'B']),
  success: outcomeSchema.optional(),
})

export const structureSchema: z.ZodType<StoryStructure> = z.strictObject({
  choices: z
    .array(choiceSchema)
    .min(1)
    .max(2)
    .refine(
      (choices) => choices[0]?.id === 'A' && (choices.length === 1 || choices[1]?.id === 'B'),
    ),
  commonFailure: effectsSchema.optional(),
  commonSuccess: effectsSchema.optional(),
  constraint: textSchema,
  situation: textSchema,
})

export const parseStructure = (text: string): StoryStructure | null => {
  try {
    const parsed = structureSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
