import {expect, it, vi} from 'vitest'
import {
  type CalendarAlarmSaveOptions,
  createCalendarAlarmSaver,
} from '../create-calendar-alarm-saver'
import {createMemoryMemo, getDueMemoryReminder} from '../../memory-assist/schedule'
import {type MemoryMemo, parseMemoryMemos} from '../../memory-assist/schema'

const options: CalendarAlarmSaveOptions = {
  alarmAt: new Date('2026-09-15T09:00:00Z'),
  memoId: 'calendar-alarm:event',
  now: new Date('2026-09-12T09:00:00Z'),
  random: () => 0,
  text: 'Changed alarm',
}
const memo = {
  ...createMemoryMemo({
    exactReminderAt: options.alarmAt.toISOString(),
    id: options.memoId,
    now: options.now,
    random: options.random,
    recallMode: 'none',
    text: 'Old alarm',
  }),
  dialogueId: 'memory-memo-calendar-alarm:event',
}

it.each([
  {body: 'Old alarm', expected: options.text},
  {body: 'My custom note', expected: 'My custom note'},
])('should handle a renamed event with a saved alarm body of $body', async ({body, expected}) => {
  let stored: ReadonlyArray<MemoryMemo> = []
  const save = createCalendarAlarmSaver({
    cleanup: vi.fn().mockResolvedValue(undefined),
    deleteMemo: vi.fn(),
    reportError: vi.fn(),
    updateMemos: async (update) => {
      const next = parseMemoryMemos(JSON.parse(JSON.stringify(update(stored))))
      if (next === null) {
        throw new Error('Expected valid persisted memos')
      }
      stored = next
      return stored
    },
  })

  await save({...options, text: 'Old alarm'})
  const [first] = stored
  expect(first).toBeDefined()
  stored = [{...first!, text: body}]
  await save(options)

  expect(stored[0]?.text).toBe(expected)
})

it('should retain the current memo when persistence fails without starting cleanup', async () => {
  const cleanup = vi.fn()
  const save = createCalendarAlarmSaver({
    cleanup,
    deleteMemo: vi.fn(),
    reportError: vi.fn(),
    updateMemos: async (update) => {
      update([memo])
      throw new Error('write failed')
    },
  })
  await expect(save(options)).rejects.toThrow('write failed')
  expect(cleanup).not.toHaveBeenCalled()
  expect(memo.dialogueId).toBe('memory-memo-calendar-alarm:event')
})

it('should rearm a consumed calendar alarm when saving the same schedule', async () => {
  let stored: ReadonlyArray<MemoryMemo> = [
    {
      ...memo,
      nextExactReminderAt: null,
      reminderEvents: [
        {
          deliveredAt: options.alarmAt.toISOString(),
          kind: 'exact',
          scheduledAt: options.alarmAt.toISOString(),
        },
      ],
      reminderHistory: [options.alarmAt.toISOString()],
    },
  ]
  const save = createCalendarAlarmSaver({
    cleanup: vi.fn().mockResolvedValue(undefined),
    deleteMemo: vi.fn(),
    reportError: vi.fn(),
    updateMemos: async (update) => {
      stored = update(stored)
      return stored
    },
  })

  await save(options)

  expect(stored[0]).toMatchObject({
    exactReminderAt: options.alarmAt.toISOString(),
    nextExactReminderAt: options.alarmAt.toISOString(),
    reminderHistory: [options.alarmAt.toISOString()],
  })
})

it.each([
  {minutes: 5, next: '2026-09-15T09:05:00.000Z'},
  {minutes: 30, next: '2026-09-15T09:15:00.000Z'},
])(
  'should rearm a consumed alarm $minutes minutes ahead without delivering early',
  async ({minutes, next}) => {
    const now = options.alarmAt
    const alarmAt = new Date(now.getTime() + minutes * 60_000)
    let stored: ReadonlyArray<MemoryMemo> = [
      {
        ...memo,
        exactReminderAdvanceMinutes: 15,
        exactReminderAt: null,
        nextExactReminderAt: null,
        reminderEvents: [
          {deliveredAt: now.toISOString(), kind: 'exact', scheduledAt: now.toISOString()},
        ],
      },
    ]
    const save = createCalendarAlarmSaver({
      cleanup: vi.fn().mockResolvedValue(undefined),
      deleteMemo: vi.fn(),
      reportError: vi.fn(),
      updateMemos: async (update) => {
        stored = update(stored)
        return stored
      },
    })

    await save({...options, alarmAt, now})

    expect(stored[0]).toMatchObject({
      exactReminderAdvanceMinutes: 15,
      nextExactReminderAt: next,
    })
    expect(getDueMemoryReminder(stored[0]!, now)).toBeNull()
    expect(getDueMemoryReminder(stored[0]!, new Date(next))).toBe('exact')
  },
)

it('should persist the rescheduled alarm before retrying previously retired dialogue cleanup', async () => {
  const retiredDialogueIds = ['memory-memo-calendar-alarm:event:retired']
  let stored: ReadonlyArray<MemoryMemo> = [{...memo, retiredDialogueIds}]
  let snapshot: ReadonlyArray<MemoryMemo> = []
  const error = new Error('cleanup failed')
  const reportError = vi.fn()
  const save = createCalendarAlarmSaver({
    cleanup: async () => {
      snapshot = stored
      throw error
    },
    deleteMemo: vi.fn(),
    reportError,
    updateMemos: async (update) => {
      stored = update(stored)
      return stored
    },
  })
  const alarmAt = new Date('2026-09-15T10:00:00Z')
  await expect(save({...options, alarmAt})).resolves.toBeUndefined()
  expect(snapshot[0]).toMatchObject({
    dialogueId: memo.dialogueId,
    exactReminderAt: alarmAt.toISOString(),
    retiredDialogueIds,
    text: memo.text,
  })
  expect(reportError).toHaveBeenCalledExactlyOnceWith(error)
})

it.each([memo.dialogueId, 'external-dialogue'])(
  'should preserve memo text, dialogue and repeat settings when rescheduling (%s)',
  async (dialogueId) => {
    const schedule = {
      exactReminderAdvanceMinutes: 15,
      exactReminderRepeatIntervalMinutes: 10,
      exactReminderRepeatUntilMinutes: 60,
    }
    let stored: ReadonlyArray<MemoryMemo> = [{...memo, ...schedule, dialogueId}]
    const cleanup = vi.fn().mockResolvedValue(undefined)
    const save = createCalendarAlarmSaver({
      cleanup,
      deleteMemo: vi.fn(),
      reportError: vi.fn(),
      updateMemos: async (update) => {
        stored = update(stored)
        return stored
      },
    })
    const alarmAt = new Date('2026-09-15T10:30:00Z')
    await save({...options, alarmAt})
    expect(stored[0]).toMatchObject({
      ...schedule,
      dialogueId,
      exactReminderAt: alarmAt.toISOString(),
      nextExactReminderAt: '2026-09-15T10:15:00.000Z',
      text: memo.text,
    })
    expect(stored[0]?.retiredDialogueIds).toBeUndefined()
  },
)

it('should reject rearming a memo awaiting deletion', async () => {
  const cleanup = vi.fn()
  const save = createCalendarAlarmSaver({
    cleanup,
    deleteMemo: vi.fn(),
    reportError: vi.fn(),
    updateMemos: async (update) => update([{...memo, deletionPending: true}]),
  })
  await expect(save(options)).rejects.toThrow('cleanup must finish')
  expect(cleanup).not.toHaveBeenCalled()
})

it('should retire and delete the legacy alarm when saving a scoped alarm', async () => {
  const legacyMemoId = 'calendar-alarm:connection:legacy-event'
  const legacyMemo = createMemoryMemo({
    exactReminderAt: options.alarmAt.toISOString(),
    id: legacyMemoId,
    now: options.now,
    random: options.random,
    recallMode: 'none',
    text: 'Legacy alarm',
  })
  let stored: ReadonlyArray<MemoryMemo> = [legacyMemo]
  const snapshots: ReadonlyArray<MemoryMemo>[] = []
  const deleteMemo = vi.fn(async (memoId: string) => {
    stored = stored.filter((memo) => memo.id !== memoId)
  })
  const save = createCalendarAlarmSaver({
    cleanup: vi.fn().mockResolvedValue(undefined),
    deleteMemo,
    reportError: vi.fn(),
    updateMemos: async (update) => {
      stored = update(stored)
      snapshots.push(stored)
      return stored
    },
  })

  await save({...options, legacyMemoId})

  expect(snapshots[0]).toEqual([
    expect.objectContaining({id: options.memoId}),
    expect.objectContaining({deletionPending: true, id: legacyMemoId}),
  ])
  expect(deleteMemo).toHaveBeenCalledExactlyOnceWith(legacyMemoId)
  expect(stored).toEqual([expect.objectContaining({id: options.memoId})])
})

it('should keep the legacy alarm inactive when its cleanup cannot start', async () => {
  const legacyMemoId = 'calendar-alarm:connection:legacy-event'
  const legacyMemo = createMemoryMemo({
    exactReminderAt: options.alarmAt.toISOString(),
    id: legacyMemoId,
    now: options.now,
    random: options.random,
    recallMode: 'none',
    text: 'Legacy alarm',
  })
  let stored: ReadonlyArray<MemoryMemo> = [legacyMemo]
  const error = new Error('legacy cleanup persistence failed')
  const reportError = vi.fn()
  const save = createCalendarAlarmSaver({
    cleanup: vi.fn().mockResolvedValue(undefined),
    deleteMemo: vi.fn().mockRejectedValue(error),
    reportError,
    updateMemos: async (update) => {
      stored = update(stored)
      return stored
    },
  })

  await expect(save({...options, legacyMemoId})).resolves.toBeUndefined()

  expect(stored).toEqual([
    expect.objectContaining({id: options.memoId}),
    expect.objectContaining({deletionPending: true, id: legacyMemoId}),
  ])
  expect(reportError).toHaveBeenCalledExactlyOnceWith(error)
})
