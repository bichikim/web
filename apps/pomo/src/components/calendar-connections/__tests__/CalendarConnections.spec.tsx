/** @vitest-environment jsdom */

import {fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {beforeEach, expect, it, vi} from 'vitest'

import {useAuth} from '../../../features/auth/AuthProvider'
import type {AuthenticationState} from '../../../features/auth/machine'
import {
  authorizeCalendarConnection,
  deleteCalendarConnection,
  listCalendarConnections,
} from '../../../features/calendar'
import {CalendarConnections} from '../CalendarConnections'

vi.mock('../../../features/calendar', () => ({
  authorizeCalendarConnection: vi.fn(),
  deleteCalendarConnection: vi.fn(),
  listCalendarConnections: vi.fn(),
}))

vi.mock('../../../features/auth/AuthProvider', () => ({useAuth: vi.fn()}))

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    session: () => ({kind: 'authenticated', provider: 'toss'}),
    state: () => ({kind: 'authenticated', provider: 'toss'}),
  })
  vi.clearAllMocks()
  vi.mocked(listCalendarConnections).mockResolvedValue([
    {accountLabel: 'person@example.com', id: 'connection-1', provider: 'google'},
  ])
  vi.mocked(authorizeCalendarConnection).mockResolvedValue(undefined)
})

it('should show provider actions in a settings popover', async () => {
  const onConnectionsChange = vi.fn()
  render(() => <CalendarConnections onConnectionsChange={onConnectionsChange} />)

  const accountLabel = await screen.findByText('person@example.com')
  const settingsButton = screen.getByRole('button', {name: '캘린더 연결 설정'})
  const settings = screen.getByRole('dialog', {name: '캘린더 연결 설정'})

  expect(settingsButton).toHaveAttribute('aria-haspopup', 'dialog')
  expect(settingsButton).toHaveAttribute('popovertarget', settings.id)
  expect(settings).toHaveAttribute('popover', 'auto')
  expect(accountLabel).toHaveClass('text-muted-foreground')
  const disconnectButton = screen.getByRole('button', {name: 'person@example.com 연결 해제'})
  expect(disconnectButton).toHaveTextContent('Google Calendar 연결 해제')
  expect(disconnectButton).toHaveClass('rounded-control')
  expect(accountLabel.closest('button')).toBe(disconnectButton)

  expect(screen.queryByRole('button', {name: 'Microsoft Outlook 연결'})).not.toBeInTheDocument()
})

it('should report a failed Google connection without offering Outlook', async () => {
  vi.mocked(listCalendarConnections).mockResolvedValue([])
  vi.mocked(authorizeCalendarConnection).mockRejectedValue(new Error('Authorization unavailable'))
  render(() => <CalendarConnections />)

  fireEvent.click(await screen.findByRole('button', {name: 'Google Calendar 연결'}))

  expect(await screen.findByRole('alert')).toHaveTextContent('캘린더 연결을 확인하지 못했습니다.')
  expect(authorizeCalendarConnection).toHaveBeenCalledExactlyOnceWith('google')
  expect(screen.queryByRole('button', {name: 'Microsoft Outlook 연결'})).not.toBeInTheDocument()
})

it('should keep the provider pending until the consent handoff finishes', async () => {
  const authorization = Promise.withResolvers<void>()
  vi.mocked(listCalendarConnections).mockResolvedValue([])
  vi.mocked(authorizeCalendarConnection).mockReturnValueOnce(authorization.promise)
  render(() => <CalendarConnections />)
  const button = await screen.findByRole('button', {name: 'Google Calendar 연결'})

  fireEvent.click(button)

  expect(authorizeCalendarConnection).toHaveBeenCalledExactlyOnceWith('google')
  expect(button).toBeDisabled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  authorization.resolve()
  await waitFor(() => expect(button).toBeEnabled())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('should refresh the calendar after returning from consent and only invalidate on a change', async () => {
  const onConnectionsChange = vi.fn()
  const list = vi.mocked(listCalendarConnections)
  list.mockResolvedValue([])
  render(() => <CalendarConnections onConnectionsChange={onConnectionsChange} />)
  const button = await screen.findByRole('button', {name: 'Google Calendar 연결'})
  fireEvent.click(button)
  await waitFor(() => expect(button).toBeEnabled())

  globalThis.dispatchEvent(new Event('focus'))
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
  expect(onConnectionsChange).not.toHaveBeenCalled()
  await screen.findByRole('button', {name: 'Google Calendar 연결'})

  list.mockResolvedValue([
    {accountLabel: 'person@example.com', id: 'connection-1', provider: 'google'},
  ])
  document.dispatchEvent(new Event('visibilitychange'))
  globalThis.dispatchEvent(new Event('focus'))

  expect(await screen.findByText('person@example.com')).toBeInTheDocument()
  expect(list).toHaveBeenCalledTimes(3)
  expect(onConnectionsChange).toHaveBeenCalledOnce()
})

it('should clear a failed consent handoff when retrying and release pending state', async () => {
  const retry = Promise.withResolvers<void>()
  vi.mocked(listCalendarConnections).mockResolvedValue([])
  vi.mocked(authorizeCalendarConnection)
    .mockRejectedValueOnce(new Error('Authorization unavailable'))
    .mockReturnValueOnce(retry.promise)
  render(() => <CalendarConnections />)
  const button = await screen.findByRole('button', {name: 'Google Calendar 연결'})
  fireEvent.click(button)
  expect(await screen.findByRole('alert')).toHaveTextContent('캘린더 연결을 확인하지 못했습니다.')
  expect(button).toBeEnabled()

  fireEvent.click(button)

  expect(authorizeCalendarConnection).toHaveBeenCalledTimes(2)
  expect(authorizeCalendarConnection).toHaveBeenLastCalledWith('google')
  expect(button).toBeDisabled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  retry.resolve()
  await waitFor(() => expect(button).toBeEnabled())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('should require a second press before disconnecting a calendar', async () => {
  const onConnectionsChange = vi.fn()
  render(() => <CalendarConnections onConnectionsChange={onConnectionsChange} />)

  const disconnectButton = await screen.findByRole('button', {
    name: 'person@example.com 연결 해제',
  })
  fireEvent.click(disconnectButton)

  expect(deleteCalendarConnection).not.toHaveBeenCalled()
  expect(disconnectButton).toHaveTextContent('정말 해제하시겠습니까?')
  expect(disconnectButton).toHaveTextContent('person@example.com')

  fireEvent.click(disconnectButton)
  await waitFor(() => expect(deleteCalendarConnection).toHaveBeenCalledWith('connection-1'))
  await waitFor(() => expect(onConnectionsChange).toHaveBeenCalledTimes(1))
})

it('should request login without fetching calendars when signed out', async () => {
  vi.mocked(useAuth).mockReturnValue({
    session: () => null,
    state: () => ({kind: 'anonymous'}),
  })
  render(() => <CalendarConnections />)

  expect(await screen.findByText('캘린더에 연결하기 위해 로그인하세요.')).toBeVisible()
  expect(listCalendarConnections).not.toHaveBeenCalled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('should load after login and restore the login notice after logout', async () => {
  const [state, setState] = createSignal<AuthenticationState>({kind: 'anonymous'})
  vi.mocked(useAuth).mockReturnValue({
    session: () => {
      const current = state()
      return current.kind === 'authenticated' ? current : null
    },
    state,
  })
  render(() => <CalendarConnections />)
  expect(screen.getByText('캘린더에 연결하기 위해 로그인하세요.')).toBeVisible()

  setState({kind: 'authenticated', provider: 'toss'})
  await waitFor(() => expect(listCalendarConnections).toHaveBeenCalledTimes(1))
  expect(await screen.findByText('person@example.com')).toBeVisible()
  expect(screen.queryByText('캘린더에 연결하기 위해 로그인하세요.')).not.toBeInTheDocument()

  setState({kind: 'anonymous'})
  expect(await screen.findByText('캘린더에 연결하기 위해 로그인하세요.')).toBeVisible()
  expect(screen.queryByText('person@example.com')).not.toBeInTheDocument()
})

it('should reload connections when the authenticated email account changes', async () => {
  const [state, setState] = createSignal<AuthenticationState>({
    email: 'first@example.com',
    kind: 'authenticated',
    provider: 'email',
  })
  vi.mocked(useAuth).mockReturnValue({
    session: () => {
      const current = state()
      return current.kind === 'authenticated' ? current : null
    },
    state,
  })
  render(() => <CalendarConnections />)
  expect(await screen.findByText('person@example.com')).toBeVisible()
  vi.mocked(listCalendarConnections).mockResolvedValue([
    {accountLabel: 'second-calendar@example.com', id: 'connection-2', provider: 'google'},
  ])

  setState({email: 'second@example.com', kind: 'authenticated', provider: 'email'})

  expect(await screen.findByText('second-calendar@example.com')).toBeVisible()
  expect(screen.queryByText('person@example.com')).not.toBeInTheDocument()
  expect(listCalendarConnections).toHaveBeenCalledTimes(2)
})

it('should report unavailable authentication without calling calendar APIs', () => {
  vi.mocked(useAuth).mockReturnValue({
    session: () => null,
    state: () => ({kind: 'unavailable'}),
  })
  render(() => <CalendarConnections />)

  expect(screen.getByRole('alert')).toHaveTextContent(
    '로그인 상태를 확인하지 못했습니다. 계정 화면에서 다시 시도해 주세요.',
  )
  expect(screen.queryByText('캘린더 연결을 확인하지 못했습니다.')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name: 'Google Calendar 연결'})).not.toBeInTheDocument()
  expect(listCalendarConnections).not.toHaveBeenCalled()
  expect(authorizeCalendarConnection).not.toHaveBeenCalled()
  expect(deleteCalendarConnection).not.toHaveBeenCalled()
})

it('should keep calendar list failures distinct from authentication failures', async () => {
  vi.mocked(listCalendarConnections).mockRejectedValueOnce(new Error('Calendar API unavailable'))
  render(() => <CalendarConnections />)

  expect(await screen.findByRole('alert')).toHaveTextContent('캘린더 연결을 확인하지 못했습니다.')
  expect(listCalendarConnections).toHaveBeenCalledTimes(1)
  expect(
    screen.queryByText('로그인 상태를 확인하지 못했습니다. 계정 화면에서 다시 시도해 주세요.'),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name: 'Google Calendar 연결'})).not.toBeInTheDocument()
})

it('should replace the checking notice with an auth error and recover after authentication', async () => {
  const [state, setState] = createSignal<AuthenticationState>({kind: 'checking'})
  vi.mocked(useAuth).mockReturnValue({
    session: () => {
      const current = state()
      return current.kind === 'authenticated' ? current : null
    },
    state,
  })
  render(() => <CalendarConnections />)
  expect(screen.getByText('캘린더 연결 확인 중…')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(listCalendarConnections).not.toHaveBeenCalled()

  setState({kind: 'unavailable'})
  expect(screen.getByRole('alert')).toHaveTextContent(
    '로그인 상태를 확인하지 못했습니다. 계정 화면에서 다시 시도해 주세요.',
  )
  expect(listCalendarConnections).not.toHaveBeenCalled()

  setState({kind: 'authenticated', provider: 'toss'})
  expect(await screen.findByText('person@example.com')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(listCalendarConnections).toHaveBeenCalledTimes(1)
})

it('should replace the visible connections when the Toss session changes', async () => {
  const [session, setSession] = createSignal({kind: 'authenticated', provider: 'toss'} as const)
  const nextConnections =
    Promise.withResolvers<Awaited<ReturnType<typeof listCalendarConnections>>>()
  vi.mocked(useAuth).mockReturnValue({session, state: session})
  render(() => <CalendarConnections />)
  expect(await screen.findByText('person@example.com')).toBeVisible()

  vi.mocked(listCalendarConnections).mockReturnValueOnce(nextConnections.promise)
  setSession({kind: 'authenticated', provider: 'toss'})

  expect(screen.queryByText('person@example.com')).not.toBeInTheDocument()
  expect(listCalendarConnections).toHaveBeenCalledTimes(2)
  nextConnections.resolve([
    {accountLabel: 'second-calendar@example.com', id: 'connection-2', provider: 'google'},
  ])
  expect(await screen.findByText('second-calendar@example.com')).toBeVisible()
})
