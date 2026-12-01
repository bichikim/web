/** @vitest-environment jsdom */
import * as m from '@paraglide/message'
import {cleanup, render, screen} from '@solidjs/testing-library'
import {type ComponentProps} from 'solid-js'
import {afterEach, expect, it, vi} from 'vitest'
import {CalendarAgenda} from '../CalendarAgenda'
import {groupCalendarEvents} from '../../../features/calendar'

vi.mock('../../calendar-alarm-control/CalendarAlarmControl', () => ({
  CalendarAlarmControl: (props: {readonly timeZone?: string}) => (
    <output aria-label="alarm time zone">{props.timeZone}</output>
  ),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const base: ComponentProps<typeof CalendarAgenda> = {
  calendar: {
    connectedConnections: 1,
    events: [],
    timeZone: 'Asia/Seoul',
    truncated: false,
    unavailableConnections: 0,
  },
  failed: false,
  loading: false,
  loginRequired: false,
  memos: {} as ComponentProps<typeof CalendarAgenda>['memos'],
  refreshFailed: false,
  selectedDate: new Date(2026, 8, 4),
  selectedEvents: [],
}
const event = {
  accountLabel: 'person@example.com',
  allDay: true,
  calendarLabel: 'work',
  end: '2026-09-06',
  id: 'connection:event',
  provider: 'google',
  start: '2026-09-05',
  title: 'Meeting',
} as const

it.each([
  [{loginRequired: true}, m.calendar_events_login_required()],
  [{loading: true}, m.calendar_loading()],
  [{failed: true}, m.calendar_events_failed()],
  [{}, m.calendar_day_empty()],
] as const)('should explain the current agenda state %j', (state, message) => {
  render(() => <CalendarAgenda {...base} {...state} />)
  expect(screen.getByText(message)).toBeVisible()
})

it('should pass the calendar time zone to event alarms', () => {
  render(() => <CalendarAgenda {...base} selectedEvents={[event]} />)
  expect(screen.getByLabelText('alarm time zone')).toHaveTextContent('Asia/Seoul')
})

it.each([' 2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z ', '\t2026-09-05T09:00:00+09:00\n'])(
  'should display a grouped timed event with surrounding whitespace: %j',
  (start) => {
    const source = {...event, allDay: false, end: '2026-09-05T01:00:00Z', start}
    const selectedEvents = groupCalendarEvents([source], ['2026-09-05'], 'Asia/Seoul').get(
      '2026-09-05',
    )!

    render(() => <CalendarAgenda {...base} selectedEvents={selectedEvents} />)

    expect(screen.getByRole('listitem')).toHaveTextContent('Meeting')
    expect(screen.getByRole('listitem')).toHaveTextContent('9:00')
  },
)

it('should show only the selected-day portion of a timed event that crosses midnight', () => {
  const source = {
    ...event,
    allDay: false,
    end: '2026-09-04T00:30:00+09:00',
    start: '2026-09-03T23:30:00+09:00',
  }
  const selectedEvents = groupCalendarEvents([source], ['2026-09-04'], 'Asia/Seoul').get(
    '2026-09-04',
  )!

  render(() => <CalendarAgenda {...base} selectedEvents={selectedEvents} />)

  const row = screen.getByRole('listitem')
  expect(row).toHaveTextContent('12:30')
  expect(row).not.toHaveTextContent('11:30')
})
