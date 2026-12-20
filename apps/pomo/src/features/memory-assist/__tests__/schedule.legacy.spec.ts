/** @vitest-environment node */
import {expect, it} from 'vitest'

import {createMemoryMemo, editMemoryMemo} from '../schedule'
import {parseMemoryMemos} from '../schema'

const NOW = new Date('2026-09-04T03:00:00.000Z')

it('should not let legacy recall deliveries shift exact-repeat cadence when the interval changes', () => {
  const memo = parseMemoryMemos([
    {
      ...createMemoryMemo({
        exactReminderAt: '2026-09-04T04:00:00.000Z',
        exactReminderRepeatIntervalMinutes: 10,
        exactReminderRepeatUntilMinutes: 60,
        id: 'memo-1',
        now: NOW,
        random: () => 0,
        recallMode: 'none',
        text: '여권 갱신하기',
      }),
      nextExactReminderAt: '2026-09-04T04:30:00.000Z',
      reminderEvents: [],
      reminderHistory: [
        '2026-09-04T04:00:00.000Z',
        '2026-09-04T04:05:00.000Z',
        '2026-09-04T04:10:00.000Z',
      ],
    },
  ])?.[0]

  expect(memo).toBeDefined()
  const edited = editMemoryMemo({
    exactReminderAt: memo!.exactReminderAt,
    exactReminderRepeatIntervalMinutes: 15,
    exactReminderRepeatUntilMinutes: 60,
    memo: memo!,
    now: new Date('2026-09-04T04:12:00.000Z'),
    random: () => 0,
    recallMode: 'none',
    text: memo!.text,
  })

  expect(edited.nextExactReminderAt).toBe('2026-09-04T04:25:00.000Z')
})
