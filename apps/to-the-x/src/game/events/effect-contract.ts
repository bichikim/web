import {z} from 'zod'
import {NODE_IDS} from '../core/resources'

const MAXIMUM_AMOUNT = 1000000
export const MAXIMUM_EFFECTS = 4
const MAXIMUM_IDENTIFIER = 100
const MAXIMUM_INFORMATION = 600
const MAXIMUM_PLANS = 3
const quantity = z.number().int().min(0).max(MAXIMUM_AMOUNT)
const identifier = z.string().min(1).max(MAXIMUM_IDENTIFIER)
const information = z.string().trim().min(1).max(MAXIMUM_INFORMATION).nullable()
export const completionKindSchema = z.enum(['success', 'partial', 'failure'])
export const eventEffectSchema = z.union([
  z.strictObject({
    delta: z.number().int().min(-MAXIMUM_AMOUNT).max(MAXIMUM_AMOUNT),
    kind: z.literal('quantity'),
    target: identifier,
  }),
  z.strictObject({kind: z.literal('information'), target: identifier, value: information}),
])
export const outcomeEffectsSchema = z.strictObject({
  outcomes: z
    .array(
      z.strictObject({
        effects: z.array(eventEffectSchema).max(MAXIMUM_EFFECTS),
        kind: completionKindSchema,
      }),
    )
    .min(1)
    .max(MAXIMUM_PLANS),
})
export const selectedEffectsSchema = z.strictObject({
  outcomes: z.partialRecord(
    completionKindSchema,
    z.strictObject({gain: eventEffectSchema.nullable(), loss: eventEffectSchema.nullable()}),
  ),
})
const budget = z.strictObject({gain: quantity, loss: quantity})
const ownerSchema = z.enum(['player', 'external', 'unknown'])
export type EffectOwner = z.infer<typeof ownerSchema>
export const effectContextSchema = z.strictObject({
  limits: z.strictObject({failure: budget, partial: budget, success: budget}),
  world: z.strictObject({
    applied: z.array(identifier),
    information: z.array(
      z.strictObject({
        id: identifier,
        location: identifier,
        lossRisk: z.string().trim().min(1).max(MAXIMUM_INFORMATION).optional(),
        name: z.string().min(1),
        unitValue: z.number().int().min(1).max(MAXIMUM_AMOUNT),
        value: information,
      }),
    ),
    locations: z.array(
      z.strictObject({
        id: identifier,
        kind: z.enum(['celestial', 'mothership']),
        name: z.string().min(1),
        owner: ownerSchema.optional(),
      }),
    ),
    quantities: z.array(
      z.strictObject({
        id: identifier,
        kind: z.enum([
          'source',
          'stock',
          'population',
          'research',
          'building',
          'ship',
          'resolution',
        ]),
        location: identifier,
        maximum: quantity,
        name: z.string().min(1),
        resource: z.enum(NODE_IDS).nullable(),
        unitValue: z.number().int().min(1).max(MAXIMUM_AMOUNT),
        value: quantity,
      }),
    ),
  }),
})
export type EventEffect = z.infer<typeof eventEffectSchema>
export type EffectContext = z.infer<typeof effectContextSchema>
export type OutcomeEffects = z.infer<typeof outcomeEffectsSchema>['outcomes'][number]
export type EffectQuantity = EffectContext['world']['quantities'][number]
export type EffectLocation = EffectContext['world']['locations'][number]
export type EffectInformation = EffectContext['world']['information'][number]
export interface EffectChange {
  readonly target: string
  readonly name: string
  readonly location: string
  readonly before: number | string | null
  readonly after: number | string | null
}
export interface EffectsApplied {
  readonly ok: true
  readonly context: EffectContext
  readonly changes: readonly EffectChange[]
}
export interface EffectsRejected {
  readonly ok: false
  readonly code: 'target' | 'range' | 'duplicate' | 'budget' | 'polarity'
}
export type EffectsResult = EffectsApplied | EffectsRejected
