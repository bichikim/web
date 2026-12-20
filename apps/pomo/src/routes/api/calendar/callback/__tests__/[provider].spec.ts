/** @vitest-environment node */
import type {APIEvent} from '@solidjs/start/server'
import {beforeEach, expect, it, vi} from 'vitest'

const dependencyMocks = vi.hoisted(() => ({
  completeConnection: vi.fn(),
  getCalendarService: vi.fn(),
  resolveUserRequest: vi.fn(),
}))

vi.mock('src/server/calendar/runtime', () => ({
  getCalendarService: dependencyMocks.getCalendarService,
}))

vi.mock('src/server/auth/resolve-user-request', () => ({
  resolveUserRequest: dependencyMocks.resolveUserRequest,
}))

vi.mock('src/env', () => ({
  env: {POMO_CALENDAR_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64')},
}))

import {GET} from '../[provider]'

const createEvent = (provider: string, query: string): APIEvent =>
  ({
    params: {provider},
    request: new Request(`https://www.pomofi.io/api/calendar/callback/${provider}?${query}`),
  }) as unknown as APIEvent

beforeEach(() => {
  vi.clearAllMocks()
  dependencyMocks.resolveUserRequest.mockResolvedValue({
    access: 'authenticated',
    cookies: [],
    userId: 'user-1',
  })
  dependencyMocks.getCalendarService.mockReturnValue({
    completeConnection: dependencyMocks.completeConnection,
  })
  dependencyMocks.completeConnection.mockResolvedValue(true)
})

it('should complete a valid provider callback and redirect to account settings', async () => {
  const response = await GET(createEvent('google', 'code=code&state=state'))

  expect(response.status).toBe(302)
  expect(response.headers.get('Location')).toBe(
    'https://www.pomofi.io/account?calendar=connected&provider=google',
  )
  expect(dependencyMocks.completeConnection).toHaveBeenCalledWith({
    code: 'code',
    provider: 'google',
    state: 'state',
    userId: 'user-1',
  })
})

it('should reject a pending Microsoft callback without exchanging the code', async () => {
  const response = await GET(createEvent('microsoft', 'code=code&state=state'))

  expect(response.status).toBe(400)
  expect(dependencyMocks.getCalendarService).not.toHaveBeenCalled()
})

it('should distinguish a rejected consent and an invalid state', async () => {
  const cancelled = await GET(createEvent('google', 'error=access_denied&state=state'))
  dependencyMocks.completeConnection.mockResolvedValueOnce(false)
  const invalid = await GET(createEvent('google', 'code=code&state=state'))

  expect(cancelled.headers.get('Location')).toContain('calendar=cancelled')
  expect(invalid.headers.get('Location')).toContain('calendar=invalid')
})

it('should return to account settings after calendar connection fails on the server', async () => {
  vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
  dependencyMocks.completeConnection.mockRejectedValueOnce(new Error('database unavailable'))
  const response = await GET(createEvent('google', 'code=sample-code&state=sample-state'))
  expect(response.status).toBe(302)
  expect(response.headers.get('Location')).toBe('https://www.pomofi.io/account?calendar=failed')
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
})

it('should require an active Pomo identity before completing consent', async () => {
  dependencyMocks.resolveUserRequest.mockResolvedValueOnce({
    access: 'anonymous',
    cookies: [],
    userId: null,
  })
  const response = await GET(createEvent('google', 'code=code&state=state'))

  expect(response.headers.get('Location')).toContain('calendar=invalid')
  expect(dependencyMocks.completeConnection).not.toHaveBeenCalled()
})

const deploymentId = '0198c000-68c3-7d2b-0000-2c00000005ec'

it.each([
  ['intoss', 'toss', null],
  ['intoss-private', `toss-private.${deploymentId}`, deploymentId],
])('should hand consent back to the authenticated %s app', async (scheme, target, expectedId) => {
  dependencyMocks.resolveUserRequest.mockResolvedValueOnce({
    access: 'anonymous',
    cookies: [],
    userId: null,
  })
  const code = 'sample-google-code'
  const state = `${target}.${'s'.repeat(43)}`
  const response = await GET(createEvent('google', `code=${code}&state=${state}`))

  expect(response.status).toBe(200)
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
  const html = await response.text()
  const href = /href="([^"]+)"/u.exec(html)?.[1]
  expect(href).toBeDefined()
  const link = new URL(href!.replaceAll('&amp;', '&'))
  expect(link.protocol).toBe(`${scheme}:`)
  expect(link.host).toBe('pomo-app')
  expect(link.pathname).toBe('/account')
  expect(link.searchParams.get('_deploymentId')).toBe(expectedId)
  expect(JSON.parse(link.searchParams.get('queryParams')!)).toEqual({
    calendarHandoff: expect.any(String),
  })
  expect(html).not.toContain(code)
  expect(html).not.toContain(state)
  expect(dependencyMocks.completeConnection).not.toHaveBeenCalled()
})
