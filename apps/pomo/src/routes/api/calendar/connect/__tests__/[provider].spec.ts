/** @vitest-environment node */
import type {APIEvent} from '@solidjs/start/server'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

import {UserRequestResolutionError} from 'src/server/auth/user-request-resolution-error'
const dependencyMocks = vi.hoisted(() => ({
  beginConnection: vi.fn(),
  getCalendarService: vi.fn(),
  resolveUserRequest: vi.fn(),
}))

vi.mock('src/server/auth/resolve-user-request', () => ({
  resolveUserRequest: dependencyMocks.resolveUserRequest,
}))
vi.mock('src/server/calendar/runtime', () => ({
  getCalendarService: dependencyMocks.getCalendarService,
}))

import {POST} from '../[provider]'

const createEvent = (provider: string, headers?: HeadersInit, query = ''): APIEvent =>
  ({
    params: {provider},
    request: new Request(`https://www.pomofi.io/api/calendar/connect/${provider}${query}`, {
      headers,
      method: 'POST',
    }),
  }) as unknown as APIEvent

beforeEach(() => {
  vi.clearAllMocks()
  dependencyMocks.resolveUserRequest.mockResolvedValue({
    access: 'user',
    cookies: [],
    userId: 'user-1',
  })
  dependencyMocks.getCalendarService.mockReturnValue({
    beginConnection: dependencyMocks.beginConnection,
  })
  dependencyMocks.beginConnection.mockResolvedValue('https://accounts.google.com/authorize')
})

afterEach(() => {
  vi.restoreAllMocks()
})

it.each(['apple', 'microsoft'])('should reject the unsupported provider %s', async (provider) => {
  const response = await POST(createEvent(provider))

  expect(response.status).toBe(400)
  expect(dependencyMocks.resolveUserRequest).not.toHaveBeenCalled()
  expect(dependencyMocks.beginConnection).not.toHaveBeenCalled()
})

it('should create an authorization URL for the authenticated user', async () => {
  const response = await POST(createEvent('google'))

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toEqual({
    authorizationUrl: 'https://accounts.google.com/authorize',
  })
  expect(dependencyMocks.beginConnection).toHaveBeenCalledWith({
    provider: 'google',
    redirectUri: 'https://www.pomofi.io/api/calendar/callback/google',
    userId: 'user-1',
  })
})

const deploymentId = '0198c000-68c3-7d2b-0000-2c00000005ec'

it.each([
  ['https://pomo-app.apps.tossmini.com', '', {kind: 'toss'}],
  [
    'https://pomo-app.private-apps.tossmini.com',
    `?deploymentId=${deploymentId}`,
    {deploymentId, kind: 'toss-private'},
  ],
])('should mark authenticated calendar starts from %s', async (origin, query, tossTarget) => {
  const response = await POST(
    createEvent('google', {Authorization: 'Bearer test-app-session', Origin: origin}, query),
  )

  expect(response.ok).toBe(true)
  expect(dependencyMocks.beginConnection).toHaveBeenCalledWith({
    provider: 'google',
    redirectUri: 'https://www.pomofi.io/api/calendar/callback/google',
    tossTarget,
    userId: 'user-1',
  })
})

it('should require the current deployment ID in the private Toss app', async () => {
  const response = await POST(
    createEvent('google', {
      Authorization: 'Bearer test-app-session',
      Origin: 'https://pomo-app.private-web.tossmini.com',
    }),
  )
  expect(response.status).toBe(400)
  expect(dependencyMocks.beginConnection).not.toHaveBeenCalled()
})

it('should report when the Neon session is invalid', async () => {
  dependencyMocks.resolveUserRequest.mockResolvedValue({
    access: 'invalid',
    cookies: ['session=refreshed'],
    userId: null,
  })

  const response = await POST(createEvent('google'))

  expect(response.status).toBe(503)
  await expect(response.json()).resolves.toEqual({error: 'authentication_unavailable'})
  expect(response.headers.getSetCookie()).toEqual(['session=refreshed'])
  expect(dependencyMocks.beginConnection).not.toHaveBeenCalled()
})

it('should preserve refreshed cookies when user resolution fails', async () => {
  const error = new Error('user mapping down')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  dependencyMocks.resolveUserRequest.mockRejectedValue(
    new UserRequestResolutionError(['session=refreshed'], error),
  )

  const response = await POST(createEvent('google'))

  expect(response.status).toBe(503)
  await expect(response.json()).resolves.toEqual({error: 'calendar_connection_unavailable'})
  expect(response.headers.getSetCookie()).toEqual(['session=refreshed'])
  expect(consoleError).toHaveBeenCalledWith('Failed to resolve calendar user', error)
})
