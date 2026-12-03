import {expect, test} from '@playwright/test'
import type {MemoryMemo} from '../../src/features/memory-assist/schema'
import {enterFocusRoom} from '../helpers/settings'

test('should attempt the next reminder when an earlier repeat has expired', async ({page}) => {
  const expiredAt = '2026-09-04T01:00:00.000Z'
  const activeAt = '2026-09-04T03:00:00.000Z'
  const expired: MemoryMemo = {
    createdAt: expiredAt,
    dialogueId: 'missing-expired-dialogue',
    exactReminderAdvanceMinutes: 0,
    exactReminderAt: expiredAt,
    exactReminderRepeatIntervalMinutes: 10,
    exactReminderRepeatUntilMinutes: 20,
    id: 'expired',
    nextExactReminderAt: expiredAt,
    nextRecallAt: null,
    recallMode: 'none',
    reinforcementIndex: 0,
    reminderEvents: [],
    reminderHistory: [],
    text: '종료된 반복 메모',
    updatedAt: expiredAt,
    version: 1,
  }
  const active: MemoryMemo = {
    ...expired,
    dialogueId: 'missing-active-dialogue',
    exactReminderAt: activeAt,
    exactReminderRepeatIntervalMinutes: null,
    exactReminderRepeatUntilMinutes: 0,
    id: 'active',
    nextExactReminderAt: activeAt,
    text: '다음 알림 메모',
  }
  await page.clock.setFixedTime(new Date('2026-09-04T03:05:00.000Z'))
  await page.addInitScript(
    (memos) => {
      localStorage.setItem('pomo:memory-memos:v1', JSON.stringify(memos))
    },
    [expired, active],
  )

  await page.goto('/')
  await enterFocusRoom(page)

  const reminderAlert = page.getByRole('alert').filter({hasText: '알림 소리를 재생하지 못했어요'})
  await expect(reminderAlert.filter({hasText: active.text})).toBeVisible()
  await expect(reminderAlert.filter({hasText: expired.text})).toHaveCount(0)
})
