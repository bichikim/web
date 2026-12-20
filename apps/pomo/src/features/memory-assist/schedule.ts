import {clampUnit} from 'src/utils/clamp-unit'

import {isMemoryMemoDeletionPending} from './is-memory-memo-deletion-pending'
import type {MemoryMemo, MemoryRecallMode, MemoryReminderKind} from './schema'
export type {MemoryReminderKind} from './schema'

const MINUTE = 60_000
const MINUTES_PER_HOUR = 60
const HOURS_PER_DAY = 24
// oxlint-disable eslint/no-magic-numbers -- These values are the user-facing recall schedule contract.
const TEN_MINUTES = 10 * MINUTE
const EIGHT_HOURS = 8 * MINUTES_PER_HOUR * MINUTE
const HOUR = MINUTES_PER_HOUR * MINUTE
const DAY = HOURS_PER_DAY * HOUR
const RANDOM_MINIMUM = TEN_MINUTES
const RANDOM_MAXIMUM = 2 * HOUR

export const MEMORY_REINFORCEMENT_INTERVALS = [
  TEN_MINUTES,
  EIGHT_HOURS,
  DAY,
  DAY * 3,
  DAY * 7,
  DAY * 14,
  DAY * 30,
] as const
// oxlint-enable eslint/no-magic-numbers

export interface GetNextRecallAtOptions {
  readonly mode: MemoryRecallMode
  readonly now: Date
  readonly random: () => number
  readonly reinforcementIndex: number
}

export interface CreateMemoryMemoOptions {
  readonly exactReminderAdvanceMinutes?: number
  readonly exactReminderAt: string | null
  readonly exactReminderRepeatIntervalMinutes?: number | null
  readonly exactReminderRepeatUntilMinutes?: number
  readonly id: string
  readonly now: Date
  readonly random: () => number
  readonly recallMode: MemoryRecallMode
  readonly text: string
}

export interface EditMemoryMemoOptions {
  readonly skipElapsedAdvanceOnRearm?: boolean
  readonly exactReminderAdvanceMinutes?: number
  readonly exactReminderAt: string | null
  readonly exactReminderRepeatIntervalMinutes?: number | null
  readonly exactReminderRepeatUntilMinutes?: number
  readonly memo: MemoryMemo
  readonly now: Date
  readonly random: () => number
  readonly recallMode: MemoryRecallMode
  readonly text: string
}

export interface AdvanceMemoryMemoOptions {
  readonly kind: MemoryReminderKind
  readonly memo: MemoryMemo
  readonly now: Date
  readonly random: () => number
}

const getScheduledReminderAt = (memo: MemoryMemo, kind: MemoryReminderKind) =>
  kind === 'exact' ? memo.nextExactReminderAt : memo.nextRecallAt

export const getScheduledReminderTime = (
  memo: MemoryMemo,
  kind: MemoryReminderKind,
): number | null => {
  const scheduledAt = getScheduledReminderAt(memo, kind)
  return scheduledAt === null ? null : Date.parse(scheduledAt)
}

const getRandomInterval = (random: () => number) => {
  const ratio = clampUnit(random(), {fallback: 0})
  return RANDOM_MINIMUM + ratio * (RANDOM_MAXIMUM - RANDOM_MINIMUM)
}

const getFirstExactReminderAt = (exactReminderAt: string | null, advanceMinutes: number) =>
  exactReminderAt === null
    ? null
    : new Date(Date.parse(exactReminderAt) - advanceMinutes * MINUTE).toISOString()

interface GetNextRepeatedExactReminderAtOptions {
  readonly exactReminderAt: string
  readonly intervalMinutes: number
  readonly now: Date
  readonly repeatUntilMinutes: number
  readonly scheduledAt: string
}

const getExactRepeatEndTime = (exactReminderAt: string, repeatUntilMinutes: number) =>
  Date.parse(exactReminderAt) + repeatUntilMinutes * MINUTE

const getNextRepeatedExactReminderAt = (options: GetNextRepeatedExactReminderAtOptions) => {
  const interval = options.intervalMinutes * MINUTE
  const scheduledTime = Date.parse(options.scheduledAt)
  const elapsedIntervals = Math.floor(Math.max(0, options.now.getTime() - scheduledTime) / interval)
  const nextTime = scheduledTime + (elapsedIntervals + 1) * interval
  const endTime = getExactRepeatEndTime(options.exactReminderAt, options.repeatUntilMinutes)
  return nextTime <= endTime ? new Date(nextTime).toISOString() : null
}

interface GetLastExactReminderScheduledAtOptions {
  readonly firstExactReminderAt: string | null
  readonly memo: MemoryMemo
}

const getLastExactReminderScheduledAt = (
  options: GetLastExactReminderScheduledAtOptions,
): string | null => {
  const lastExactReminderEvent = options.memo.reminderEvents.findLast(
    (event) => event.kind === 'exact',
  )

  if (lastExactReminderEvent !== undefined) {
    return lastExactReminderEvent.scheduledAt
  }

  const repeatIntervalMinutes = options.memo.exactReminderRepeatIntervalMinutes
  if (options.firstExactReminderAt === null || repeatIntervalMinutes === null) {
    return null
  }

  const firstScheduledTime = Date.parse(options.firstExactReminderAt)
  const interval = repeatIntervalMinutes * MINUTE
  let lastScheduledTime: number | null = null
  let nextScheduledTime = firstScheduledTime

  for (const deliveredAt of options.memo.reminderHistory.filter(
    (time) => Date.parse(time) >= firstScheduledTime,
  )) {
    const elapsedIntervals = Math.floor(
      Math.max(0, Date.parse(deliveredAt) - nextScheduledTime) / interval,
    )
    lastScheduledTime = nextScheduledTime
    nextScheduledTime += (elapsedIntervals + 1) * interval
  }

  return lastScheduledTime === null ? null : new Date(lastScheduledTime).toISOString()
}

const getWholeMinutes = (value: number, minimum: number) => Math.max(minimum, Math.trunc(value))

const getExactReminderSchedule = (
  options: Pick<
    CreateMemoryMemoOptions,
    | 'exactReminderAdvanceMinutes'
    | 'exactReminderAt'
    | 'exactReminderRepeatIntervalMinutes'
    | 'exactReminderRepeatUntilMinutes'
  >,
) => {
  const exactReminderAdvanceMinutes =
    options.exactReminderAt === null
      ? 0
      : getWholeMinutes(options.exactReminderAdvanceMinutes ?? 0, 0)
  const exactReminderRepeatIntervalMinutes =
    options.exactReminderAt === null ||
    options.exactReminderRepeatIntervalMinutes === undefined ||
    options.exactReminderRepeatIntervalMinutes === null
      ? null
      : getWholeMinutes(options.exactReminderRepeatIntervalMinutes, 1)
  const exactReminderRepeatUntilMinutes =
    exactReminderRepeatIntervalMinutes === null
      ? 0
      : getWholeMinutes(options.exactReminderRepeatUntilMinutes ?? 0, 0)

  return {
    exactReminderAdvanceMinutes,
    exactReminderRepeatIntervalMinutes,
    exactReminderRepeatUntilMinutes,
    nextExactReminderAt: getFirstExactReminderAt(
      options.exactReminderAt,
      exactReminderAdvanceMinutes,
    ),
  }
}

interface GetNextExactReminderAtAfterEditOptions {
  readonly skipElapsedAdvanceOnRearm: boolean
  readonly exactReminderAt: string | null
  readonly exactSchedule: ReturnType<typeof getExactReminderSchedule>
  readonly exactScheduleChanged: boolean
  readonly memo: MemoryMemo
  readonly now: Date
}

const getNextExactReminderAtAfterEdit = (
  options: GetNextExactReminderAtAfterEditOptions,
): string | null => {
  const currentNextExactReminderAt = options.memo.nextExactReminderAt

  if (currentNextExactReminderAt === null) {
    const next = options.exactSchedule.nextExactReminderAt
    if (
      options.skipElapsedAdvanceOnRearm &&
      options.exactReminderAt !== null &&
      next !== null &&
      Date.parse(next) <= options.now.getTime() &&
      Date.parse(options.exactReminderAt) > options.now.getTime()
    ) {
      return options.exactReminderAt
    }
    return next
  }

  if (!options.exactScheduleChanged) {
    return currentNextExactReminderAt
  }

  if (options.exactReminderAt !== options.memo.exactReminderAt) {
    return options.exactSchedule.nextExactReminderAt
  }

  if (options.exactReminderAt === null) {
    return null
  }

  const firstExactReminderAt = getFirstExactReminderAt(
    options.memo.exactReminderAt,
    options.memo.exactReminderAdvanceMinutes,
  )

  if (firstExactReminderAt !== null && currentNextExactReminderAt === firstExactReminderAt) {
    const nextFirstExactReminderAt = options.exactSchedule.nextExactReminderAt
    if (nextFirstExactReminderAt !== firstExactReminderAt) {
      return nextFirstExactReminderAt
    }

    const repeatIntervalMinutes = options.exactSchedule.exactReminderRepeatIntervalMinutes
    if (
      repeatIntervalMinutes === null ||
      Date.parse(currentNextExactReminderAt) > options.now.getTime()
    ) {
      return currentNextExactReminderAt
    }

    return getNextRepeatedExactReminderAt({
      exactReminderAt: options.exactReminderAt,
      intervalMinutes: repeatIntervalMinutes,
      now: options.now,
      repeatUntilMinutes: options.exactSchedule.exactReminderRepeatUntilMinutes,
      scheduledAt: firstExactReminderAt,
    })
  }

  const repeatIntervalMinutes = options.exactSchedule.exactReminderRepeatIntervalMinutes

  if (repeatIntervalMinutes === null) {
    return currentNextExactReminderAt
  }

  if (repeatIntervalMinutes !== options.memo.exactReminderRepeatIntervalMinutes) {
    const lastExactReminderScheduledAt = getLastExactReminderScheduledAt({
      firstExactReminderAt,
      memo: options.memo,
    })
    const scheduledAt =
      lastExactReminderScheduledAt ??
      (options.memo.exactReminderRepeatIntervalMinutes === null
        ? currentNextExactReminderAt
        : new Date(
            Date.parse(currentNextExactReminderAt) -
              options.memo.exactReminderRepeatIntervalMinutes * MINUTE,
          ).toISOString())

    return getNextRepeatedExactReminderAt({
      exactReminderAt: options.exactReminderAt,
      intervalMinutes: repeatIntervalMinutes,
      now: options.now,
      repeatUntilMinutes: options.exactSchedule.exactReminderRepeatUntilMinutes,
      scheduledAt,
    })
  }

  const endTime =
    Date.parse(options.exactReminderAt) +
    options.exactSchedule.exactReminderRepeatUntilMinutes * MINUTE
  return Date.parse(currentNextExactReminderAt) <= endTime ? currentNextExactReminderAt : null
}

export const getNextRecallAt = (options: GetNextRecallAtOptions): string | null => {
  switch (options.mode) {
    case 'none':
      return null
    case 'random':
      return new Date(options.now.getTime() + getRandomInterval(options.random)).toISOString()
    case 'reinforcement': {
      const interval =
        MEMORY_REINFORCEMENT_INTERVALS[options.reinforcementIndex] ??
        MEMORY_REINFORCEMENT_INTERVALS.at(-1)
      return new Date(options.now.getTime() + interval).toISOString()
    }
  }

  options.mode satisfies never
}

export const createMemoryMemo = (options: CreateMemoryMemoOptions): MemoryMemo => {
  const timestamp = options.now.toISOString()
  const exactSchedule = getExactReminderSchedule(options)
  const recallMode = options.exactReminderAt === null ? options.recallMode : 'none'
  return {
    createdAt: timestamp,
    dialogueId: null,
    ...exactSchedule,
    exactReminderAt: options.exactReminderAt,
    id: options.id,
    nextRecallAt: getNextRecallAt({
      mode: recallMode,
      now: options.now,
      random: options.random,
      reinforcementIndex: 0,
    }),
    recallMode,
    reinforcementIndex: 0,
    reminderEvents: [],
    reminderHistory: [],
    text: options.text.trim(),
    updatedAt: timestamp,
    version: 1,
  }
}

export const editMemoryMemo = (options: EditMemoryMemoOptions): MemoryMemo => {
  const nextText = options.text.trim()
  const recallMode = options.exactReminderAt === null ? options.recallMode : 'none'
  const textChanged = nextText !== options.memo.text
  const recallScheduleChanged = textChanged || recallMode !== options.memo.recallMode
  const exactSchedule = getExactReminderSchedule(options)
  const exactScheduleChanged =
    options.exactReminderAt !== options.memo.exactReminderAt ||
    exactSchedule.exactReminderAdvanceMinutes !== options.memo.exactReminderAdvanceMinutes ||
    exactSchedule.exactReminderRepeatIntervalMinutes !==
      options.memo.exactReminderRepeatIntervalMinutes ||
    exactSchedule.exactReminderRepeatUntilMinutes !== options.memo.exactReminderRepeatUntilMinutes
  const nextExactReminderAt = getNextExactReminderAtAfterEdit({
    exactReminderAt: options.exactReminderAt,
    exactSchedule,
    exactScheduleChanged,
    memo: options.memo,
    now: options.now,
    skipElapsedAdvanceOnRearm: options.skipElapsedAdvanceOnRearm ?? false,
  })

  return {
    ...options.memo,
    dialogueId: textChanged ? null : options.memo.dialogueId,
    exactReminderAdvanceMinutes: exactSchedule.exactReminderAdvanceMinutes,
    exactReminderAt: options.exactReminderAt,
    exactReminderRepeatIntervalMinutes: exactSchedule.exactReminderRepeatIntervalMinutes,
    exactReminderRepeatUntilMinutes: exactSchedule.exactReminderRepeatUntilMinutes,
    nextExactReminderAt,
    nextExactReminderRearmed:
      nextExactReminderAt !== null &&
      options.memo.reminderEvents.some(
        (event) => event.kind === 'exact' && event.scheduledAt === nextExactReminderAt,
      )
        ? true
        : undefined,
    nextRecallAt: recallScheduleChanged
      ? getNextRecallAt({
          mode: recallMode,
          now: options.now,
          random: options.random,
          reinforcementIndex: 0,
        })
      : options.memo.nextRecallAt,
    recallMode,
    reinforcementIndex: recallScheduleChanged ? 0 : options.memo.reinforcementIndex,
    text: nextText,
    updatedAt: options.now.toISOString(),
  }
}

export const getActiveExactReminderTime = (memo: MemoryMemo, nowTime: number): number | null => {
  if (memo.nextExactReminderAt === null) {
    return null
  }

  const exactRepeatEnded =
    memo.exactReminderAt !== null &&
    memo.exactReminderRepeatIntervalMinutes !== null &&
    nowTime > getExactRepeatEndTime(memo.exactReminderAt, memo.exactReminderRepeatUntilMinutes)
  return exactRepeatEnded ? null : Date.parse(memo.nextExactReminderAt)
}

export const getNextMemoryReminderTime = (memo: MemoryMemo, nowTime: number): number | null => {
  const exactTime = getActiveExactReminderTime(memo, nowTime)
  const recallTime = memo.nextRecallAt === null ? null : Date.parse(memo.nextRecallAt)
  return exactTime === null || recallTime === null
    ? (exactTime ?? recallTime)
    : Math.min(exactTime, recallTime)
}

export const getDueMemoryReminder = (memo: MemoryMemo, now: Date): MemoryReminderKind | null => {
  if (isMemoryMemoDeletionPending(memo)) {
    return null
  }

  const nowTime = now.getTime()
  const exactReminderTime = getActiveExactReminderTime(memo, nowTime)
  if (exactReminderTime !== null && exactReminderTime <= nowTime) {
    return 'exact'
  }

  if (memo.nextRecallAt !== null && Date.parse(memo.nextRecallAt) <= nowTime) {
    return 'recall'
  }

  return null
}

export const advanceMemoryMemo = (options: AdvanceMemoryMemoOptions): MemoryMemo => {
  const scheduledAt = getScheduledReminderAt(options.memo, options.kind)

  if (scheduledAt === null) {
    throw new Error('Cannot record a reminder without its scheduled time.')
  }

  const shouldAdvanceRecall = options.kind === 'recall'
  const nextReinforcementIndex =
    shouldAdvanceRecall && options.memo.recallMode === 'reinforcement'
      ? options.memo.reinforcementIndex + 1
      : options.memo.reinforcementIndex
  const nextExactReminderAt = (() => {
    if (
      options.kind !== 'exact' ||
      options.memo.exactReminderAt === null ||
      options.memo.exactReminderRepeatIntervalMinutes === null
    ) {
      return options.kind === 'exact' ? null : options.memo.nextExactReminderAt
    }

    return getNextRepeatedExactReminderAt({
      exactReminderAt: options.memo.exactReminderAt,
      intervalMinutes: options.memo.exactReminderRepeatIntervalMinutes,
      now: options.now,
      repeatUntilMinutes: options.memo.exactReminderRepeatUntilMinutes,
      scheduledAt,
    })
  })()

  return {
    ...options.memo,
    exactReminderAt:
      options.kind === 'exact' && nextExactReminderAt === null
        ? null
        : options.memo.exactReminderAt,
    nextExactReminderAt,
    nextExactReminderRearmed:
      options.kind === 'exact' ? undefined : options.memo.nextExactReminderRearmed,
    nextRecallAt: shouldAdvanceRecall
      ? getNextRecallAt({
          mode: options.memo.recallMode,
          now: options.now,
          random: options.random,
          reinforcementIndex: nextReinforcementIndex,
        })
      : options.memo.nextRecallAt,
    reinforcementIndex: nextReinforcementIndex,
    reminderEvents: [
      ...options.memo.reminderEvents,
      {
        deliveredAt: options.now.toISOString(),
        kind: options.kind,
        scheduledAt,
      },
    ],
    reminderHistory: [...options.memo.reminderHistory, options.now.toISOString()],
    updatedAt: options.now.toISOString(),
  }
}
