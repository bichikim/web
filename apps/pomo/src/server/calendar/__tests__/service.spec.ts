/** @vitest-environment node */
import {beforeEach, expect, it, vi} from 'vitest'

const tokenMocks = vi.hoisted(() => ({
  createOpaqueToken: vi.fn(),
  hashOpaqueToken: vi.fn(),
}))
const challengeMocks = vi.hoisted(() => ({createCodeChallenge: vi.fn()}))

vi.mock('src/server/utils/token', () => tokenMocks)
vi.mock('../create-code-challenge', () => challengeMocks)

import {type CalendarRepository} from '../../repositories/calendar'
import {createGoogleCalendarProvider} from '../providers/google'
import type {CalendarProvider} from '../providers/types'
import {createCalendarService} from '../service'
import type {TokenVault} from '../token-vault'

const googleProvider: CalendarProvider = {
  createAuthorizationUrl: vi.fn(() => 'https://accounts.google.com/authorize'),
  exchangeCode: vi.fn(),
  listEvents: vi.fn(),
  provider: 'google',
  readAccount: vi.fn(),
  refreshTokens: vi.fn(),
}
const repository: CalendarRepository = {
  consumeOauthState: vi.fn(),
  createOauthState: vi.fn(),
  deleteConnection: vi.fn(),
  listConnections: vi.fn(),
  saveConnection: vi.fn(),
  withLockedTokens: vi.fn(),
}
const vault: TokenVault = {
  open: vi.fn(),
  seal: vi.fn(() => 'sealed-tokens'),
}
const providerFor = () => googleProvider

beforeEach(() => {
  vi.clearAllMocks()
  tokenMocks.createOpaqueToken.mockReset()
  tokenMocks.hashOpaqueToken.mockReset()
  challengeMocks.createCodeChallenge.mockReset()
  tokenMocks.createOpaqueToken.mockReturnValueOnce('state-token').mockReturnValueOnce('verifier')
  tokenMocks.hashOpaqueToken.mockImplementation((token: string) => `hash:${token}`)
  challengeMocks.createCodeChallenge.mockReturnValue('challenge')
})

const deploymentId = '0198c000-68c3-7d2b-0000-2c00000005ec'

it.each([
  [undefined, 'state-token'],
  [{kind: 'toss'}, 'toss.state-token'],
  [{deploymentId, kind: 'toss-private'}, `toss-private.${deploymentId}.state-token`],
] as const)(
  'should bind OAuth state to the owner for %j before returning the provider URL',
  async (tossTarget, state) => {
    vi.mocked(repository.createOauthState).mockResolvedValue(undefined)
    const service = createCalendarService({
      now: () => new Date('2026-09-04T10:00:00.000Z'),
      providerFor,
      repository,
      vault,
    })

    await expect(
      service.beginConnection({
        provider: 'google',
        redirectUri: 'https://pomofi.io/api/calendar/callback/google',
        tossTarget,
        userId: 'user-1',
      }),
    ).resolves.toBe('https://accounts.google.com/authorize')
    expect(challengeMocks.createCodeChallenge).toHaveBeenCalledWith('verifier')
    expect(repository.createOauthState).toHaveBeenCalledWith({
      codeVerifier: 'verifier',
      expiresAt: new Date('2026-09-04T10:10:00.000Z'),
      provider: 'google',
      redirectUri: 'https://pomofi.io/api/calendar/callback/google',
      stateHash: `hash:${state}`,
      userId: 'user-1',
    })
    expect(googleProvider.createAuthorizationUrl).toHaveBeenCalledWith({
      codeChallenge: 'challenge',
      redirectUri: 'https://pomofi.io/api/calendar/callback/google',
      state,
    })
  },
)

it('should exchange one consumed OAuth state and store encrypted account tokens', async () => {
  vi.mocked(repository.consumeOauthState).mockResolvedValue({
    codeVerifier: 'verifier',
    redirectUri: 'https://pomofi.io/api/calendar/callback/google',
    userId: 'user-1',
  })
  vi.mocked(googleProvider.exchangeCode).mockResolvedValue({
    accessToken: 'access',
    expiresAt: '2026-09-04T11:00:00.000Z',
    refreshToken: 'refresh',
  })
  vi.mocked(googleProvider.readAccount).mockResolvedValue({
    label: 'person@example.com',
    subject: 'google-subject',
  })
  const service = createCalendarService({
    now: () => new Date('2026-09-04T10:00:00.000Z'),
    providerFor,
    repository,
    vault,
  })

  await expect(
    service.completeConnection({
      code: 'code',
      provider: 'google',
      state: 'state-token',
      userId: 'user-1',
    }),
  ).resolves.toBe(true)
  expect(repository.consumeOauthState).toHaveBeenCalledWith(
    'google',
    'hash:state-token',
    new Date('2026-09-04T10:00:00.000Z'),
    'user-1',
  )
  expect(repository.saveConnection).toHaveBeenCalledWith({
    accountLabel: 'person@example.com',
    encryptedTokens: 'sealed-tokens',
    provider: 'google',
    providerSubject: 'google-subject',
    userId: 'user-1',
  })
})

it('should refresh expired tokens and preserve events from another account failing', async () => {
  vi.mocked(repository.listConnections).mockResolvedValue([
    {
      accountLabel: 'work@example.com',
      encryptedTokens: 'google-sealed',
      id: 'google-connection',
      provider: 'google',
    },
    {
      accountLabel: 'Personal',
      encryptedTokens: 'personal-sealed',
      id: 'personal-connection',
      provider: 'google',
    },
  ])
  vi.mocked(vault.open).mockImplementation((encryptedTokens) =>
    encryptedTokens === 'google-sealed'
      ? {
          accessToken: 'expired',
          expiresAt: '2026-09-04T09:00:00.000Z',
          refreshToken: 'google-refresh',
        }
      : encryptedTokens === 'sealed-tokens'
        ? {
            accessToken: 'fresh',
            expiresAt: '2026-09-04T11:00:00.000Z',
            refreshToken: 'new-refresh',
          }
        : {
            accessToken: 'personal-access',
            expiresAt: '2026-09-04T11:00:00.000Z',
            refreshToken: 'personal-refresh',
          },
  )
  vi.mocked(repository.withLockedTokens).mockImplementation(async (_connectionId, operation) =>
    operation('google-sealed'),
  )
  vi.mocked(googleProvider.refreshTokens).mockResolvedValue({
    accessToken: 'fresh',
    expiresAt: '2026-09-04T11:00:00.000Z',
    refreshToken: 'new-refresh',
  })
  vi.mocked(googleProvider.listEvents).mockImplementation(async ({accessToken}) => {
    if (accessToken === 'personal-access') {
      throw new Error('Personal calendar unavailable')
    }
    return {
      events: [
        {
          allDay: false,
          calendarLabel: '업무',
          end: '2026-09-04T11:00:00.000Z',
          id: 'event-1',
          start: '2026-09-04T10:30:00.000Z',
          title: '회의',
        },
      ],
      truncated: true,
      unavailableCalendars: 0,
    }
  })
  const service = createCalendarService({
    now: () => new Date('2026-09-04T10:00:00.000Z'),
    providerFor,
    repository,
    vault,
  })

  await expect(
    service.listEvents({
      displayTimeZone: 'Asia/Seoul',
      end: '2026-09-05T00:00:00.000Z',
      start: '2026-09-04T10:00:00.000Z',
      userId: 'user-1',
    }),
  ).resolves.toEqual({
    connectedConnections: 2,
    events: [
      {
        accountLabel: 'work@example.com',
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T11:00:00.000Z',
        id: 'google-connection:event-1',
        provider: 'google',
        start: '2026-09-04T10:30:00.000Z',
        title: '회의',
      },
    ],
    truncated: true,
    unavailableConnections: 1,
  })
  expect(googleProvider.listEvents).toHaveBeenCalledWith({
    accessToken: 'fresh',
    displayTimeZone: 'Asia/Seoul',
    end: '2026-09-05T00:00:00.000Z',
    start: '2026-09-04T10:00:00.000Z',
  })
  expect(repository.withLockedTokens).toHaveBeenCalledWith(
    'google-connection',
    expect.any(Function),
  )
})

it('should preserve more than forty events for the calendar view', async () => {
  vi.mocked(repository.listConnections).mockResolvedValue([
    {
      accountLabel: 'work@example.com',
      encryptedTokens: 'google-sealed',
      id: 'google-connection',
      provider: 'google',
    },
  ])
  vi.mocked(vault.open).mockReturnValue({
    accessToken: 'access',
    expiresAt: '2026-09-04T11:00:00.000Z',
    refreshToken: 'refresh',
  })
  vi.mocked(googleProvider.listEvents).mockResolvedValue({
    events: Array.from({length: 41}, (_, index) => ({
      allDay: true,
      calendarLabel: '업무',
      end: `2026-09-${String(index + 2).padStart(2, '0')}`,
      id: `event-${index}`,
      start: `2026-09-${String(index + 1).padStart(2, '0')}`,
      title: `일정 ${index}`,
    })),
    truncated: false,
    unavailableCalendars: 0,
  })
  const service = createCalendarService({providerFor, repository, vault})

  const result = await service.listEvents({
    displayTimeZone: 'UTC',
    end: '2026-10-01T00:00:00.000Z',
    start: '2026-09-01T00:00:00.000Z',
    userId: 'user-1',
  })

  expect(result.events).toHaveLength(41)
})

it('should preserve events when one connected calendar is unavailable', async () => {
  vi.mocked(repository.listConnections).mockResolvedValue([
    {
      accountLabel: 'work@example.com',
      encryptedTokens: 'google-sealed',
      id: 'google-connection',
      provider: 'google',
    },
  ])
  vi.mocked(vault.open).mockReturnValue({
    accessToken: 'access',
    expiresAt: null,
    refreshToken: null,
  })
  vi.mocked(googleProvider.listEvents).mockResolvedValue({
    events: [
      {
        allDay: true,
        calendarLabel: '업무',
        end: '2026-09-05',
        id: 'event-1',
        start: '2026-09-04',
        title: '회의',
      },
    ],
    truncated: false,
    unavailableCalendars: 1,
  })
  const service = createCalendarService({providerFor, repository, vault})

  await expect(
    service.listEvents({
      displayTimeZone: 'UTC',
      end: '2026-09-06T00:00:00.000Z',
      start: '2026-09-03T00:00:00.000Z',
      userId: 'user-1',
    }),
  ).resolves.toEqual({
    connectedConnections: 1,
    events: [
      {
        accountLabel: 'work@example.com',
        allDay: true,
        calendarLabel: '업무',
        end: '2026-09-05',
        id: 'google-connection:event-1',
        provider: 'google',
        start: '2026-09-04',
        title: '회의',
      },
    ],
    truncated: false,
    unavailableConnections: 1,
  })
})

it('should include valid noon starts and progress, but exclude noon ends and zero-length events', async () => {
  vi.mocked(repository.listConnections).mockResolvedValue([
    {
      accountLabel: 'work@example.com',
      encryptedTokens: 'google-sealed',
      id: 'google-connection',
      provider: 'google',
    },
  ])
  vi.mocked(vault.open).mockReturnValue({
    accessToken: 'access',
    expiresAt: null,
    refreshToken: null,
  })
  vi.mocked(googleProvider.listEvents).mockResolvedValue({
    events: [
      {
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T16:30:00.000Z',
        id: 'starts-at-noon',
        start: '2026-09-04T16:00:00.000Z',
        title: '정오 시작',
      },
      {
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T16:00:00.001Z',
        id: 'in-progress-at-noon',
        start: '2026-09-04T15:30:00.000Z',
        title: '정오 진행 중',
      },
      {
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T16:00:00.000Z',
        id: 'ends-at-noon',
        start: '2026-09-04T15:30:00.000Z',
        title: '정오 종료',
      },
      {
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T16:30:00.000Z',
        id: 'starts-after-noon',
        start: '2026-09-04T16:00:00.001Z',
        title: '정오 이후 시작',
      },
      {
        allDay: false,
        calendarLabel: '업무',
        end: '2026-09-04T16:00:00.000Z',
        id: 'zero-duration-at-noon',
        start: '2026-09-04T16:00:00.000Z',
        title: '정오 단일 시점',
      },
      {
        allDay: true,
        calendarLabel: '업무',
        calendarTimeZone: 'Pacific/Kiritimati',
        end: '2026-09-06',
        id: 'all-day-in-another-calendar-zone',
        start: '2026-09-05',
        title: '다른 시간대 종일 일정',
      },
      {
        allDay: true,
        calendarLabel: '업무',
        calendarTimeZone: 'Asia/Shanghai',
        end: '2026-09-06',
        id: 'all-day-starts-at-noon',
        start: '2026-09-05',
        title: '정오에 시작하는 종일 일정',
      },
      {
        allDay: true,
        calendarLabel: '업무',
        calendarTimeZone: 'Asia/Shanghai',
        end: '2026-09-05',
        id: 'all-day-ends-at-noon',
        start: '2026-09-04',
        title: '정오에 끝나는 종일 일정',
      },
      {
        allDay: true,
        calendarLabel: '업무',
        end: '2026-09-05',
        id: 'all-day-on-local-date',
        start: '2026-09-04',
        title: '종일',
      },
      {
        allDay: true,
        calendarLabel: '업무',
        end: '2026-09-04',
        id: 'all-day-ended-before-local-date',
        start: '2026-09-03',
        title: '전날 종일',
      },
    ],
    truncated: false,
    unavailableCalendars: 0,
  })
  const service = createCalendarService({providerFor, repository, vault})

  const result = await service.listEvents({
    at: '2026-09-04T16:00:00.000Z',
    displayTimeZone: 'America/New_York',
    userId: 'user-1',
  })

  expect(googleProvider.listEvents).toHaveBeenCalledWith({
    accessToken: 'access',
    displayTimeZone: 'America/New_York',
    end: '2026-09-04T16:00:01.000Z',
    lookupInstant: '2026-09-04T16:00:00.000Z',
    start: '2026-09-04T15:59:59.000Z',
  })
  expect(result.events.map((event) => event.id)).toEqual([
    'google-connection:all-day-on-local-date',
    'google-connection:in-progress-at-noon',
    'google-connection:starts-at-noon',
    'google-connection:all-day-in-another-calendar-zone',
    'google-connection:all-day-starts-at-noon',
  ])
})

it('should keep the same Google event independent across calendars and connections', async () => {
  vi.mocked(repository.listConnections).mockResolvedValue(
    ['connection-1', 'connection-2'].map((id) => ({
      accountLabel: 'Account',
      encryptedTokens: 'tokens',
      id,
      provider: 'google' as const,
    })),
  )
  vi.mocked(vault.open).mockReturnValue({
    accessToken: 'access',
    expiresAt: null,
    refreshToken: null,
  })
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (input) =>
    Response.json({
      items: new URL(String(input)).pathname.endsWith('/calendarList')
        ? [
            {id: 'work', summary: 'Calendar'},
            {id: 'personal', summary: 'Calendar'},
          ]
        : [{end: {date: '2026-09-06'}, id: 'abcde12345', start: {date: '2026-09-05'}}],
    }),
  )
  const provider = createGoogleCalendarProvider({clientId: 'client', clientSecret: 'secret', fetch})
  const service = createCalendarService({providerFor: () => provider, repository, vault})
  const result = await service.listEvents({
    displayTimeZone: 'UTC',
    end: '2026-10-01T00:00:00Z',
    start: '2026-09-01T00:00:00Z',
    userId: 'user-1',
  })
  expect(result.unavailableConnections).toBe(0)
  expect(result.events.map((event) => event.id).sort()).toEqual([
    'connection-1:["personal","abcde12345"]',
    'connection-1:["work","abcde12345"]',
    'connection-2:["personal","abcde12345"]',
    'connection-2:["work","abcde12345"]',
  ])
})
