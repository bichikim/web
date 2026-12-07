import {z} from 'zod'
import {CONTEXT_SCALE} from './context-score'
import {choiceTraitsSchema, type TraitChange} from './choice-traits'
import {ownedArtifactsSchema} from './event-artifacts'

export const EVENT_TASKS = [
  'research',
  'analysis',
  'repair',
  'rescue',
  'transport',
  'negotiation',
  'containment',
] as const
export type EventTask = (typeof EVENT_TASKS)[number]
export const MAXIMUM_DECISIONS = 32
export const MAXIMUM_TEXT = 240
export const MAXIMUM_NAME = 100
export const contextScoreSchema = z.number().min(CONTEXT_SCALE.minimum).max(CONTEXT_SCALE.maximum)
const text = z.string().trim().min(1).max(MAXIMUM_TEXT)
const INITIAL_TRAITS = {care: 5, conservation: 5, curiosity: 5, risk: 5}
export const playerContextSchema = z.strictObject({
  artifacts: ownedArtifactsSchema.default([]),
  current: z.strictObject({
    energy: contextScoreSchema,
    facility: contextScoreSchema,
    food: contextScoreSchema,
    personnel: contextScoreSchema,
    research: z.partialRecord(z.enum(EVENT_TASKS), contextScoreSchema),
  }),
  decisions: z
    .array(
      z.strictObject({
        choice: z.enum(['resolve', 'ignore']),
        choiceId: z.string().min(1).max(MAXIMUM_NAME).optional(),
        conditions: z
          .strictObject({
            energy: contextScoreSchema,
            food: contextScoreSchema,
            researchLevel: contextScoreSchema,
            risk: contextScoreSchema,
          })
          .optional(),
        id: z.string().min(1).max(MAXIMUM_NAME),
        importance: contextScoreSchema,
        place: z.string().min(1).max(MAXIMUM_NAME),
        summary: text,
        task: z.enum(EVENT_TASKS),
        traits: choiceTraitsSchema.optional(),
      }),
    )
    .max(MAXIMUM_DECISIONS)
    .refine((entries) => new Set(entries.map((entry) => entry.id)).size === entries.length)
    .default([]),
  scale: z
    .strictObject({
      maximum: z.literal(CONTEXT_SCALE.maximum),
      minimum: z.literal(CONTEXT_SCALE.minimum),
    })
    .default(CONTEXT_SCALE),
  traits: z
    .strictObject({
      care: contextScoreSchema,
      conservation: contextScoreSchema,
      curiosity: contextScoreSchema,
      risk: contextScoreSchema,
    })
    .default(INITIAL_TRAITS),
})
export type PlayerContext = z.infer<typeof playerContextSchema>
export const eventPlayerSchema = playerContextSchema.pick({current: true, scale: true})
export type EventPlayerContext = z.infer<typeof eventPlayerSchema>
export type PastDecision = PlayerContext['decisions'][number]
export interface DecisionInput {
  readonly id: string
  readonly place: string
  readonly task: EventTask
  readonly choice: 'resolve' | 'ignore'
  readonly choiceId?: string
  readonly traits?: readonly TraitChange[]
  readonly summary: string
  readonly risk: number
}
export const DEFAULT_PLAYER: PlayerContext = {
  artifacts: [],
  current: {
    energy: 1.6,
    facility: 10,
    food: 1.6,
    personnel: 0.4,
    research: {
      analysis: 0,
      containment: 0,
      negotiation: 0,
      repair: 0,
      rescue: 0,
      research: 0,
      transport: 0,
    },
  },
  decisions: [],
  scale: CONTEXT_SCALE,
  traits: INITIAL_TRAITS,
}
