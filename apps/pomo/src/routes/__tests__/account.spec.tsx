/** @vitest-environment jsdom */

import {cleanup, render, screen} from '@solidjs/testing-library'
import {afterEach, expect, it, vi} from 'vitest'

import AccountRoute from '../account'

const mocks = vi.hoisted(() => ({search: {} as Record<string, string | string[] | undefined>}))

vi.mock('@solidjs/router', () => ({useSearchParams: () => [mocks.search]}))
vi.mock('../../components/account-page/TossCalendarCompletion', () => ({
  TossCalendarCompletion: (props: {readonly handoff: string}) => <p>{props.handoff}</p>,
}))
vi.mock('../../components/account-page/AccountPage', () => ({
  AccountPage: (props: {
    calendarConnectionFailed?: boolean
    connectedCalendarProvider?: string
  }) => (
    <p>
      {props.calendarConnectionFailed
        ? 'calendar failed'
        : (props.connectedCalendarProvider ?? 'account')}
    </p>
  ),
}))

afterEach(cleanup)

it('should show the connected Google provider after authorization', () => {
  mocks.search = {calendar: 'connected', provider: 'google'}
  render(() => <AccountRoute />)
  expect(screen.getByText('google')).toBeVisible()
})

it.each([
  {},
  {calendar: 'connected', provider: 'microsoft'},
  {calendar: 'connected', provider: 'unknown'},
  {calendar: 'connected', provider: ['google', 'microsoft']},
])('should show the ordinary account page without a valid successful callback: %j', (search) => {
  mocks.search = search
  render(() => <AccountRoute />)
  expect(screen.getByText('account')).toBeVisible()
})

it('should pass a failed OAuth callback to the account page', () => {
  mocks.search = {calendar: 'failed'}
  render(() => <AccountRoute />)
  expect(screen.getByText('calendar failed')).toBeVisible()
})
