import {uniq} from 'es-toolkit/array'
import {isMemoryMemoDeletionPending} from '../memory-assist'
import {isMemoryMemoOwnedDialogue} from '../memory-assist/dialogue-id'
import {createMemoryMemo, editMemoryMemo} from '../memory-assist/schedule'
import type {MemoryMemo} from '../memory-assist/schema'

export interface CalendarAlarmSaveOptions {
  readonly memoId: string
  readonly legacyMemoId?: string
  readonly text: string
  readonly alarmAt: Date
  readonly now: Date
  readonly random: () => number
}

export interface CalendarAlarmSaveDependencies {
  readonly updateMemos: (
    update: (memos: ReadonlyArray<MemoryMemo>) => ReadonlyArray<MemoryMemo>,
  ) => Promise<ReadonlyArray<MemoryMemo>>
  readonly cleanup: (memoId: string) => Promise<void>
  readonly deleteMemo: (memoId: string) => Promise<void>
  readonly reportError: (error: unknown) => void
}

const editCalendarAlarm = (memo: MemoryMemo, options: CalendarAlarmSaveOptions): MemoryMemo => {
  const generatedText = options.text.trim()
  // Older alarms lack a saved template. Adopt it only when the current text matches.
  const matchesGeneratedText = memo.text === (memo.calendarAlarmGeneratedText ?? generatedText)
  const alarm = editMemoryMemo({
    exactReminderAdvanceMinutes: memo.exactReminderAdvanceMinutes,
    exactReminderAt: options.alarmAt.toISOString(),
    exactReminderRepeatIntervalMinutes: memo.exactReminderRepeatIntervalMinutes,
    exactReminderRepeatUntilMinutes: memo.exactReminderRepeatUntilMinutes,
    memo,
    now: options.now,
    random: options.random,
    recallMode: 'none',
    skipElapsedAdvanceOnRearm: true,
    text: matchesGeneratedText ? generatedText : memo.text,
  })
  if (!matchesGeneratedText) {
    return alarm
  }

  const {dialogueId} = memo
  const retireDialogue =
    dialogueId !== null &&
    alarm.dialogueId !== dialogueId &&
    isMemoryMemoOwnedDialogue(dialogueId, memo.id)
  return {
    ...alarm,
    calendarAlarmGeneratedText: generatedText,
    ...(retireDialogue && {
      retiredDialogueIds: uniq([...(memo.retiredDialogueIds ?? []), dialogueId]),
    }),
  }
}

/** Persists an alarm and retirement intent; cleanup failures remain retryable. */
export const createCalendarAlarmSaver =
  (dependencies: CalendarAlarmSaveDependencies) =>
  async (options: CalendarAlarmSaveOptions): Promise<void> => {
    const updatedMemos = await dependencies.updateMemos((currentMemos) => {
      const existingMemo = currentMemos.find((memo) => memo.id === options.memoId)
      if (existingMemo !== undefined && isMemoryMemoDeletionPending(existingMemo)) {
        throw new Error('Calendar alarm cleanup must finish before rearming.')
      }

      const legacyMemo =
        options.legacyMemoId === undefined || options.legacyMemoId === options.memoId
          ? undefined
          : currentMemos.find((memo) => memo.id === options.legacyMemoId)

      const alarm: MemoryMemo =
        existingMemo === undefined
          ? {
              ...createMemoryMemo({
                exactReminderAt: options.alarmAt.toISOString(),
                id: options.memoId,
                now: options.now,
                random: options.random,
                recallMode: 'none',
                text: options.text,
              }),
              calendarAlarmGeneratedText: options.text.trim(),
            }
          : editCalendarAlarm(existingMemo, options)
      const pendingLegacyMemo =
        legacyMemo === undefined || isMemoryMemoDeletionPending(legacyMemo)
          ? legacyMemo
          : {...legacyMemo, deletionPending: true as const}
      return [
        alarm,
        ...(pendingLegacyMemo === undefined ? [] : [pendingLegacyMemo]),
        ...currentMemos.filter(
          (memo) => memo.id !== options.memoId && memo.id !== options.legacyMemoId,
        ),
      ]
    })
    await dependencies.cleanup(options.memoId).catch(dependencies.reportError)
    if (
      options.legacyMemoId !== undefined &&
      options.legacyMemoId !== options.memoId &&
      updatedMemos.some((memo) => memo.id === options.legacyMemoId)
    ) {
      await dependencies.deleteMemo(options.legacyMemoId).catch(dependencies.reportError)
    }
  }
