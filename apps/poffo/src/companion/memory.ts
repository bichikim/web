import {z} from 'zod'
import {
  conversationSummaryFormat,
  MAXIMUM_SUMMARY_LENGTH,
  readSummaryJson,
} from './conversation-context.js'

export const MEMORY_CATEGORIES = ['fact', 'preference', 'project'] as const
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number]

export interface CompanionStoredMemory {
  readonly id: string
  readonly text: string
}

export interface CompanionMemoryPage {
  readonly memories: readonly CompanionStoredMemory[]
  readonly nextCursor: string | null
}

export const MEMORY_VECTOR_DIMENSIONS = 512
export const MAXIMUM_MEMORY_CANDIDATES = 8
export const MAXIMUM_ACCOUNT_MEMORIES = 100
const MEMORY_DECISIONS = ['new', 'changed', 'unchanged', 'temporary'] as const
const RETIREMENT_REASONS = ['duplicate', 'obsolete'] as const
const MAXIMUM_MEMORY_LENGTH = 280
const MAXIMUM_MEMORY_KEY = 100

export const memorySource = z.object({at: z.int().nonnegative(), id: z.uuid()})
export type MemorySource = z.infer<typeof memorySource>

const memoryKey = z
  .string()
  .trim()
  .min(1)
  .max(MAXIMUM_MEMORY_KEY)
  .regex(/^[a-z0-9][a-z0-9._-]*$/u)
const memoryCandidate = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  decision: z.enum(MEMORY_DECISIONS),
  evidence: z.string().trim().min(1).max(MAXIMUM_MEMORY_LENGTH),
  key: memoryKey,
  sourceIndex: z.int().nonnegative(),
  text: z.string().trim().min(1).max(MAXIMUM_MEMORY_LENGTH),
})

const memoryRetirement = z.discriminatedUnion('reason', [
  z.object({
    evidence: z.null(),
    keepKey: memoryKey,
    key: memoryKey,
    reason: z.literal('duplicate'),
    sourceIndex: z.null(),
  }),
  z.object({
    evidence: z.string().trim().min(1).max(MAXIMUM_MEMORY_LENGTH),
    keepKey: z.null(),
    key: memoryKey,
    reason: z.literal('obsolete'),
    sourceIndex: z.int().nonnegative(),
  }),
])
export type MemoryRetirement = z.infer<typeof memoryRetirement>

const memorySummary = z.object({
  memories: z.array(z.unknown()).max(MAXIMUM_MEMORY_CANDIDATES),
  retirements: z.array(z.unknown()).max(MAXIMUM_MEMORY_CANDIDATES).catch([]),
  summary: z.string().trim().min(1).max(MAXIMUM_SUMMARY_LENGTH),
})

export const readMemorySummary = (text: string) => {
  const parsed = memorySummary.safeParse(readSummaryJson(text))
  if (!parsed.success) {
    return undefined
  }
  return {
    memories: parsed.data.memories.flatMap((item) => {
      const candidate = memoryCandidate.safeParse(item)
      return candidate.success ? [candidate.data] : []
    }),
    retirements: parsed.data.retirements.flatMap((item) => {
      const retirement = memoryRetirement.safeParse(item)
      return retirement.success ? [retirement.data] : []
    }),
    summary: parsed.data.summary,
  }
}

export const conversationMemoryFormat = {
  ...conversationSummaryFormat,
  name: 'poffo_conversation_summary_with_memory',
  schema: {
    ...conversationSummaryFormat.schema,
    properties: {
      ...conversationSummaryFormat.schema.properties,
      memories: {
        items: {
          additionalProperties: false,
          properties: {
            category: {enum: MEMORY_CATEGORIES, type: 'string'},
            decision: {enum: MEMORY_DECISIONS, type: 'string'},
            evidence: {type: 'string'},
            key: {type: 'string'},
            sourceIndex: {type: 'integer'},
            text: {type: 'string'},
          },
          required: ['category', 'decision', 'evidence', 'key', 'sourceIndex', 'text'],
          type: 'object',
        },
        maxItems: MAXIMUM_MEMORY_CANDIDATES,
        type: 'array',
      },
      retirements: {
        items: {
          additionalProperties: false,
          properties: {
            evidence: {type: ['string', 'null']},
            keepKey: {type: ['string', 'null']},
            key: {type: 'string'},
            reason: {enum: RETIREMENT_REASONS, type: 'string'},
            sourceIndex: {type: ['integer', 'null']},
          },
          required: ['key', 'reason', 'keepKey', 'sourceIndex', 'evidence'],
          type: 'object',
        },
        maxItems: MAXIMUM_MEMORY_CANDIDATES,
        type: 'array',
      },
    },
    required: ['summary', 'memories', 'retirements'],
  },
} as const
