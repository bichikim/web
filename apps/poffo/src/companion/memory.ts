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
export const MAXIMUM_MEMORY_REVIEW_ITEMS = 4
const MEMORY_DECISIONS = ['new', 'changed', 'unchanged', 'temporary'] as const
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

const duplicateMemory = z
  .object({keepKey: memoryKey, key: memoryKey})
  .transform((item) => ({...item, reason: 'duplicate' as const}))
const obsoleteMemory = z
  .object({
    evidence: z.string().trim().min(1).max(MAXIMUM_MEMORY_LENGTH),
    key: memoryKey,
    sourceIndex: z.int().nonnegative(),
  })
  .transform((item) => ({...item, reason: 'obsolete' as const}))
export type MemoryRetirement = z.output<typeof duplicateMemory> | z.output<typeof obsoleteMemory>

const reviewItems = z.array(z.unknown()).max(MAXIMUM_MEMORY_REVIEW_ITEMS).catch([])

const memorySummary = z.object({
  duplicates: reviewItems,
  memories: z.array(z.unknown()).max(MAXIMUM_MEMORY_CANDIDATES),
  obsolete: reviewItems,
  summary: z.string().trim().min(1).max(MAXIMUM_SUMMARY_LENGTH),
})

export const readMemorySummary = (text: string) => {
  const parsed = memorySummary.safeParse(readSummaryJson(text))
  if (!parsed.success) {
    return undefined
  }
  const duplicates = parsed.data.duplicates.flatMap((item) => {
    const duplicate = duplicateMemory.safeParse(item)
    return duplicate.success ? [duplicate.data] : []
  })
  const obsolete = parsed.data.obsolete.flatMap((item) => {
    const retirement = obsoleteMemory.safeParse(item)
    return retirement.success ? [retirement.data] : []
  })
  return {
    memories: parsed.data.memories.flatMap((item) => {
      const candidate = memoryCandidate.safeParse(item)
      return candidate.success ? [candidate.data] : []
    }),
    retirements: [...duplicates, ...obsolete],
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
      duplicates: {
        description:
          'Redundant saved copies whose durable details are covered by a retained memory.',
        items: {
          additionalProperties: false,
          properties: {keepKey: {type: 'string'}, key: {type: 'string'}},
          required: ['key', 'keepKey'],
          type: 'object',
        },
        maxItems: MAXIMUM_MEMORY_REVIEW_ITEMS,
        type: 'array',
      },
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
      obsolete: {
        description: 'Saved facts explicitly invalidated by a numbered user message.',
        items: {
          additionalProperties: false,
          properties: {
            evidence: {type: 'string'},
            key: {type: 'string'},
            sourceIndex: {type: 'integer'},
          },
          required: ['key', 'sourceIndex', 'evidence'],
          type: 'object',
        },
        maxItems: MAXIMUM_MEMORY_REVIEW_ITEMS,
        type: 'array',
      },
    },
    required: ['summary', 'memories', 'duplicates', 'obsolete'],
  },
} as const
