import {z} from 'zod'
import {normalizeStoredInteger} from 'src/utils/runtime-storage/normalize-stored-integer'

const MILLISECONDS_PER_MINUTE = 60_000

export const MEMORY_RECALL_MODES = ['none', 'random', 'reinforcement'] as const
export const MAXIMUM_MEMORY_MEMO_LENGTH = 200

export type MemoryRecallMode = (typeof MEMORY_RECALL_MODES)[number]

const MEMORY_REMINDER_KINDS = ['exact', 'recall'] as const
export type MemoryReminderKind = (typeof MEMORY_REMINDER_KINDS)[number]

const memoryReminderEventSchema = z.object({
  deliveredAt: z.iso.datetime(),
  kind: z.enum(MEMORY_REMINDER_KINDS),
  scheduledAt: z.iso.datetime(),
})

export type MemoryReminderEvent = z.infer<typeof memoryReminderEventSchema>

const memoryMemoSchema = z.object({
  calendarAlarmGeneratedText: z.string().min(1).optional(),
  createdAt: z.iso.datetime(),
  deletionPending: z.literal(true).optional(),
  dialogueId: z.string().min(1).nullable(),
  exactReminderAdvanceMinutes: z
    .preprocess(normalizeStoredInteger, z.number().int().nonnegative())
    .default(0),
  exactReminderAt: z.iso.datetime().nullable(),
  exactReminderRepeatIntervalMinutes: z.number().int().positive().nullable().default(null),
  exactReminderRepeatUntilMinutes: z.number().int().nonnegative().default(0),
  id: z.string().min(1),
  nextExactReminderAt: z.iso.datetime().nullable().optional(),
  // Marks an explicit rearm that intentionally reuses a delivered occurrence time.
  nextExactReminderRearmed: z.literal(true).optional(),
  nextRecallAt: z.iso.datetime().nullable(),
  recallMode: z.enum(MEMORY_RECALL_MODES),
  reinforcementIndex: z.number().int().nonnegative(),
  // Preserve occurrence times for deliveries recorded by this version.
  reminderEvents: z.array(memoryReminderEventSchema).readonly().default([]),
  // Keep delivery-only timestamps for readers that only understand the v1 shape.
  reminderHistory: z.array(z.iso.datetime()).readonly(),
  retiredDialogueIds: z.array(z.string().min(1)).readonly().optional(),
  text: z.string().trim().min(1).max(MAXIMUM_MEMORY_MEMO_LENGTH),
  updatedAt: z.iso.datetime(),
  version: z.literal(1),
})

const getFirstExactReminderAt = (
  memo: Pick<z.infer<typeof memoryMemoSchema>, 'exactReminderAdvanceMinutes' | 'exactReminderAt'>,
) => {
  if (memo.exactReminderAt === null) {
    return null
  }

  if (memo.exactReminderAdvanceMinutes === 0) {
    return memo.exactReminderAt
  }

  return new Date(
    Date.parse(memo.exactReminderAt) - memo.exactReminderAdvanceMinutes * MILLISECONDS_PER_MINUTE,
  ).toISOString()
}

const hasConsumedExactReminder = (memo: z.infer<typeof memoryMemoSchema>) => {
  const firstExactReminderAt = getFirstExactReminderAt(memo)
  if (firstExactReminderAt === null) {
    return false
  }

  if (memo.reminderEvents.length > 0) {
    return memo.reminderEvents.some((event) => event.kind === 'exact')
  }

  return memo.reminderHistory.some(
    (deliveredAt) => Date.parse(deliveredAt) >= Date.parse(firstExactReminderAt),
  )
}

const isIntentionalExactReminderRearm = (memo: z.infer<typeof memoryMemoSchema>) =>
  memo.nextExactReminderRearmed === true &&
  memo.nextExactReminderAt !== undefined &&
  memo.nextExactReminderAt !== null &&
  memo.reminderEvents.some(
    (event) => event.kind === 'exact' && event.scheduledAt === memo.nextExactReminderAt,
  )

const getNormalizedNextExactReminderAt = (memo: z.infer<typeof memoryMemoSchema>) => {
  if (memo.nextExactReminderAt !== undefined) {
    if (
      memo.nextExactReminderAt !== null &&
      !isIntentionalExactReminderRearm(memo) &&
      memo.reminderEvents.some(
        (event) => event.kind === 'exact' && event.scheduledAt === memo.nextExactReminderAt,
      )
    ) {
      return null
    }

    return memo.nextExactReminderAt
  }

  return hasConsumedExactReminder(memo) ? null : getFirstExactReminderAt(memo)
}

const normalizedMemoryMemoSchema = memoryMemoSchema.transform((memo) => {
  const hasExactReminder = memo.exactReminderAt !== null
  const hasIntentionalRearm = isIntentionalExactReminderRearm(memo)
  const memoWithoutRearmMarker = {...memo}
  delete memoWithoutRearmMarker.nextExactReminderRearmed

  return {
    ...memoWithoutRearmMarker,
    ...(hasIntentionalRearm ? {nextExactReminderRearmed: true as const} : {}),
    nextExactReminderAt: getNormalizedNextExactReminderAt(memo),
    nextRecallAt: hasExactReminder ? null : memo.nextRecallAt,
    recallMode: hasExactReminder ? ('none' as const) : memo.recallMode,
    reinforcementIndex: hasExactReminder ? 0 : memo.reinforcementIndex,
  }
})

export type MemoryMemo = z.infer<typeof normalizedMemoryMemoSchema>

export const parseMemoryMemos = (value: unknown): ReadonlyArray<MemoryMemo> | null => {
  const result = z.array(normalizedMemoryMemoSchema).readonly().safeParse(value)
  return result.success ? result.data : null
}
