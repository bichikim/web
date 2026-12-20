/** @vitest-environment node */
import type {APIEvent} from '@solidjs/start/server'
import {H3Event} from 'h3'
import {beforeEach, expect, it, vi} from 'vitest'

const mocks = vi.hoisted(() => ({completeConnection: vi.fn(), resolveUserRequest: vi.fn()}))
vi.mock('src/env', () => ({
  env: {POMO_CALENDAR_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64')},
}))
vi.mock('src/server/auth/resolve-user-request', () => ({
  resolveUserRequest: mocks.resolveUserRequest,
}))
vi.mock('src/server/calendar/runtime', () => ({getCalendarService: () => mocks}))

import {GET as providerCallback} from '../callback/[provider]'
import {POST} from '../complete'

const oauthState = `toss.${'s'.repeat(43)}`
const TEST_ORIGIN = 'https://www.pomofi.io'

const readHandoffFromCallback = async (): Promise<string> => {
  const url = new URL('/api/calendar/callback/google', TEST_ORIGIN)
  url.searchParams.set('code', 'sample-google-code')
  url.searchParams.set('state', oauthState)
  const response = await providerCallback({
    params: {provider: 'google'},
    request: new Request(url),
  } as unknown as APIEvent)
  const href = /href="([^"]+)"/u.exec(await response.text())?.[1]
  expect(href).toBeDefined()
  return JSON.parse(new URL(href!).searchParams.get('queryParams')!).calendarHandoff
}

const createEvent = (handoff: string, authorization?: string): APIEvent => {
  const request = new Request(new URL('/api/calendar/complete', TEST_ORIGIN), {
    body: JSON.stringify({handoff}),
    headers: {
      ...(authorization === undefined ? {} : {Authorization: authorization}),
      'Content-Type': 'application/json',
    },
    method: 'POST',
  })
  return {nativeEvent: new H3Event(request), request} as APIEvent
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveUserRequest.mockResolvedValue({access: 'user', cookies: [], userId: 'toss-owner'})
  mocks.completeConnection.mockResolvedValue(true)
})

it('should carry browser consent through to the authenticated Toss user', async () => {
  const handoff = await readHandoffFromCallback()
  expect(mocks.completeConnection).not.toHaveBeenCalled()

  const completion = await POST(createEvent(handoff, 'Bearer test-app-session'))
  expect(completion.status).toBe(200)
  await expect(completion.json()).resolves.toEqual({provider: 'google'})
  expect(mocks.completeConnection).toHaveBeenCalledExactlyOnceWith({
    code: 'sample-google-code',
    provider: 'google',
    state: oauthState,
    userId: 'toss-owner',
  })
})

it('should require an authenticated app session before completing a handoff', async () => {
  const handoff = await readHandoffFromCallback()
  expect((await POST(createEvent(handoff))).status).toBe(401)

  mocks.resolveUserRequest.mockResolvedValueOnce({access: 'anonymous', cookies: [], userId: null})
  expect((await POST(createEvent(handoff, 'Bearer stale-app-session'))).status).toBe(401)
  expect(mocks.completeConnection).not.toHaveBeenCalled()
})

it('should reject an invalid handoff or a state the current user cannot consume', async () => {
  expect((await POST(createEvent('unreadable-ticket', 'Bearer test-app-session'))).status).toBe(400)
  expect(mocks.completeConnection).not.toHaveBeenCalled()

  const handoff = await readHandoffFromCallback()
  mocks.completeConnection.mockResolvedValueOnce(false)
  expect((await POST(createEvent(handoff, 'Bearer test-app-session'))).status).toBe(400)
})
