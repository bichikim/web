/** @vitest-environment jsdom */

import {MemoryRouter, query, useAction} from '@solidjs/router'
import {fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import flushPromises from 'flush-promises'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

const sessionMocks = vi.hoisted(() => ({
  clearStoredAppSession: vi.fn(),
  completeAccountLink: vi.fn(),
  createTossLoginSession: vi.fn(),
  readAccountSession: vi.fn(),
  readStoredAppSession: vi.fn(),
  requestAccountLinkEmail: vi.fn(),
  revokeTossLoginSession: vi.fn(),
  signOutWebSession: vi.fn(),
  validateAppSession: vi.fn(),
}))

vi.mock('../../user-auth/app-session', () => ({
  clearStoredAppSession: sessionMocks.clearStoredAppSession,
  createTossLoginSession: sessionMocks.createTossLoginSession,
  readStoredAppSession: sessionMocks.readStoredAppSession,
  requestAccountLinkEmail: sessionMocks.requestAccountLinkEmail,
  revokeTossLoginSession: sessionMocks.revokeTossLoginSession,
  validateAppSession: sessionMocks.validateAppSession,
}))
vi.mock('../../user-auth/web-session', () => ({
  completeAccountLink: sessionMocks.completeAccountLink,
  readAccountSession: sessionMocks.readAccountSession,
  signOutWebSession: sessionMocks.signOutWebSession,
}))

import {apiFetch} from '../../http-client'
import {useCloudTextUsage} from '../../cloud-text/use-cloud-text-usage'
import {createTossLoginSessionAction, revokeTossLoginSessionAction} from '../../user-auth/actions'
import {signOutAccountSessionAction} from '../actions'
import {AuthProvider, useAuth} from '../AuthProvider'

let webSession: {readonly email: string} | null = null
let tossToken: string | null = null

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VITE_POMO_IS_APPS_IN_TOSS', '')
  webSession = null
  tossToken = null
  sessionMocks.readAccountSession.mockImplementation(() => Promise.resolve(webSession))
  sessionMocks.readStoredAppSession.mockImplementation(() => Promise.resolve(tossToken))
  sessionMocks.validateAppSession.mockResolvedValue(true)
  sessionMocks.createTossLoginSession.mockImplementation(() => {
    tossToken = 'app-token'
    return Promise.resolve('app-token')
  })
  sessionMocks.revokeTossLoginSession.mockImplementation(() => {
    tossToken = null
    return Promise.resolve({storageStatus: 'cleared'})
  })
  sessionMocks.signOutWebSession.mockImplementation(() => {
    webSession = null
    return Promise.resolve(true)
  })
})

afterEach(() => {
  query.clear()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('should synchronize every consumer after a web sign-out action', async () => {
  webSession = {email: 'user@example.com'}

  render(() => <MemoryRouter root={WebAuthenticationRoot} />)

  await waitFor(() => {
    expect(screen.getByTestId('first-authentication')).toHaveTextContent('user@example.com')
  })
  expect(screen.getByTestId('second-authentication')).toHaveTextContent('user@example.com')
  fireEvent.click(screen.getByRole('button', {name: '웹 로그아웃'}))

  await waitFor(() => {
    expect(screen.getByTestId('first-authentication')).toHaveTextContent('anonymous')
    expect(screen.getByTestId('second-authentication')).toHaveTextContent('anonymous')
  })
})

it.each([
  {checkedSession: null, elapsedMs: 0},
  {checkedSession: {email: 'other@example.com'}, elapsedMs: 0},
  {checkedSession: null, elapsedMs: 1},
])(
  'should coalesce unauthorized replies and publish $checkedSession after $elapsedMs milliseconds',
  async ({checkedSession, elapsedMs}) => {
    const startedAt = Date.UTC(2026, 11, 19)
    using clock = vi.spyOn(Date, 'now').mockReturnValue(startedAt)
    webSession = {email: 'user@example.com'}
    const recheck = Promise.withResolvers<typeof checkedSession>()
    sessionMocks.readAccountSession
      .mockResolvedValueOnce(webSession)
      .mockReturnValueOnce(recheck.promise)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, {status: 401})))
    render(() => <MemoryRouter root={WebAuthenticationRoot} />)
    const first = screen.getByTestId('first-authentication')
    const second = screen.getByTestId('second-authentication')
    await waitFor(() => expect(first).toHaveTextContent('user@example.com'), {interval: 1})
    clock.mockReturnValue(startedAt + elapsedMs)

    await Promise.all([
      apiFetch('cloud-text', {recheckWebSessionOnUnauthorized: true}),
      apiFetch('calendar/events', {recheckWebSessionOnUnauthorized: true}),
    ])
    expect(first).toHaveTextContent('user@example.com')
    expect(sessionMocks.readAccountSession).toHaveBeenCalledTimes(2)

    recheck.resolve(checkedSession)
    await waitFor(
      () => {
        const expected = checkedSession?.email ?? 'anonymous'
        expect(first).toHaveTextContent(expected)
        expect(second).toHaveTextContent(expected)
      },
      {interval: 1},
    )
    expect(sessionMocks.readAccountSession).toHaveBeenCalledTimes(2)
  },
)

it('should publish a successful sign-out before an older session check finishes', async () => {
  using clock = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 19))
  webSession = {email: 'user@example.com'}
  const previous = webSession
  const recheck = Promise.withResolvers<typeof previous>()
  sessionMocks.readAccountSession
    .mockResolvedValueOnce(previous)
    .mockReturnValueOnce(recheck.promise)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, {status: 401})))
  render(() => <MemoryRouter root={WebAuthenticationRoot} />)
  const first = screen.getByTestId('first-authentication')
  const second = screen.getByTestId('second-authentication')
  await waitFor(() => expect(first).toHaveTextContent(previous.email), {interval: 1})

  await apiFetch('calendar/events', {recheckWebSessionOnUnauthorized: true})
  expect(sessionMocks.readAccountSession).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', {name: '웹 로그아웃'}))

  try {
    await waitFor(() => expect(first).toHaveTextContent('anonymous'), {interval: 1})
    expect(second).toHaveTextContent('anonymous')
  } finally {
    recheck.resolve(previous)
    await flushPromises()
  }
  expect(first).toHaveTextContent('anonymous')
  expect(second).toHaveTextContent('anonymous')
})

it('should keep the usage request settled when rechecking confirms the same web account', async () => {
  using clock = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 19))
  webSession = {email: 'user@example.com'}
  const current = webSession
  const recheck = Promise.withResolvers<typeof current>()
  sessionMocks.readAccountSession
    .mockResolvedValueOnce(current)
    .mockReturnValueOnce(recheck.promise)
  const usageFetch = vi
    .fn()
    .mockResolvedValue(new Response(null, {status: 403}))
    .mockResolvedValueOnce(new Response(null, {status: 401}))
  vi.stubGlobal('fetch', usageFetch)
  render(() => (
    <MemoryRouter
      root={() => (
        <AuthProvider>
          <AuthenticationStatus name="authentication" />
          <CloudUsageStatus />
        </AuthProvider>
      )}
    />
  ))

  await waitFor(() => expect(sessionMocks.readAccountSession).toHaveBeenCalledTimes(2), {
    interval: 1,
  })
  recheck.resolve({...current})
  await flushPromises()

  expect(screen.getByTestId('authentication')).toHaveTextContent(current.email)
  expect(screen.getByRole('status')).toHaveTextContent('사용량을 불러올 수 없어요.')
  expect(usageFetch).toHaveBeenCalledTimes(1)
})

it('should synchronize Toss login and logout actions through the shared session query', async () => {
  vi.stubEnv('VITE_POMO_IS_APPS_IN_TOSS', 'true')

  render(() => <MemoryRouter root={TossAuthenticationRoot} />)

  await waitFor(() => {
    expect(screen.getByTestId('first-authentication')).toHaveTextContent('anonymous')
  })
  fireEvent.click(screen.getByRole('button', {name: '토스 로그인'}))
  await waitFor(() => {
    expect(screen.getByTestId('first-authentication')).toHaveTextContent('toss')
    expect(screen.getByTestId('second-authentication')).toHaveTextContent('toss')
  })

  fireEvent.click(screen.getByRole('button', {name: '토스 로그아웃'}))
  await waitFor(() => {
    expect(screen.getByTestId('first-authentication')).toHaveTextContent('anonymous')
    expect(screen.getByTestId('second-authentication')).toHaveTextContent('anonymous')
  })
})

const AuthenticationStatus = (props: {readonly name: string}) => {
  const authentication = useAuth()
  const label = () => {
    const session = authentication.session()

    if (session === null) {
      return authentication.state().kind
    }

    return session.provider === 'email' ? session.email : session.provider
  }

  return <p data-testid={props.name}>{label()}</p>
}

const CloudUsageStatus = () => {
  const cloud = useCloudTextUsage()
  return <p role="status">{cloud.error() ? '사용량을 불러올 수 없어요.' : '사용량 확인 중'}</p>
}

const WebAuthenticationRoot = () => {
  const signOut = useAction(signOutAccountSessionAction)

  return (
    <AuthProvider>
      <AuthenticationStatus name="first-authentication" />
      <AuthenticationStatus name="second-authentication" />
      <button onClick={() => signOut(new FormData())}>웹 로그아웃</button>
    </AuthProvider>
  )
}

const TossAuthenticationRoot = () => {
  const login = useAction(createTossLoginSessionAction)
  const logout = useAction(revokeTossLoginSessionAction)

  return (
    <AuthProvider>
      <AuthenticationStatus name="first-authentication" />
      <AuthenticationStatus name="second-authentication" />
      <button onClick={() => login()}>토스 로그인</button>
      <button onClick={() => logout()}>토스 로그아웃</button>
    </AuthProvider>
  )
}
