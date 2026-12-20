/** @vitest-environment node */
import {expect, it, vi} from 'vitest'

import {listCalendarEvents} from 'src/features/calendar/client'
import {createDeviceCalendarTool} from 'src/features/chat/device-calendar-tool'
import {planDeviceCalendar} from 'src/features/chat/plan-device-calendar'

vi.mock('src/features/calendar/client', () => ({listCalendarEvents: vi.fn()}))

const clock = {now: '2026-09-05T10:30:00.000Z', timeZone: 'Asia/Seoul'}

it('should settle calendar lookup when the device calendar tool is closed during fetch', async () => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof listCalendarEvents>>>()
  const started = Promise.withResolvers<void>()
  vi.mocked(listCalendarEvents).mockImplementationOnce(() => {
    started.resolve()
    return pending.promise
  })

  const tool = createDeviceCalendarTool(clock)
  const planner = planDeviceCalendar({
    context: {messages: [], summary: ''},
    generateText: vi.fn().mockResolvedValue(
      JSON.stringify({
        at: '',
        end: '2026-09-14T00:00',
        name: 'calendar_lookup',
        start: '2026-09-12T00:00',
      }),
    ),
    modelId: 'gemma-4-e2b',
    tool: tool.endpoint,
  })

  await started.promise
  tool.close()

  await expect(planner).resolves.toContain('캘린더 일정을 조회하지 못했습니다.')
})
