import {z} from 'zod'
import {MAXIMUM_CONTEXT_TURNS} from './conversation-archive.js'

export const MINIMUM_COMPACTION_PERCENT = 1
export const MAXIMUM_COMPACTION_PERCENT = 99
export const MINIMUM_COMPACTION_TURNS = 3
export const MAXIMUM_COMPACTION_TURNS = MAXIMUM_CONTEXT_TURNS
const LEGACY_MAXIMUM_COMPACTION_TURNS = 1000

export const cloudCompactionPolicy = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('tokens'),
    percent: z.int().min(MINIMUM_COMPACTION_PERCENT).max(MAXIMUM_COMPACTION_PERCENT),
  }),
  z.strictObject({
    method: z.literal('turns'),
    turns: z
      .int()
      .min(MINIMUM_COMPACTION_TURNS)
      .max(LEGACY_MAXIMUM_COMPACTION_TURNS)
      .transform((turns) => Math.min(turns, MAXIMUM_COMPACTION_TURNS)),
  }),
])

export type CloudCompactionPolicy = z.infer<typeof cloudCompactionPolicy>
export const DEFAULT_CLOUD_COMPACTION = {
  method: 'tokens',
  percent: 65,
} as const satisfies CloudCompactionPolicy
