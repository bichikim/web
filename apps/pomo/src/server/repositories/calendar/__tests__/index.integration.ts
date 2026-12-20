/** @vitest-environment node */
import {PGlite} from '@electric-sql/pglite'
import {drizzle} from 'drizzle-orm/pglite'
import {readFile} from 'node:fs/promises'
import {afterAll, beforeAll, expect, it, vi} from 'vitest'

import {calendarConnections} from 'src/server/database/schema/calendar'
import {calendarRepository} from '..'

const mocks = vi.hoisted(() => ({getDatabase: vi.fn()}))
vi.mock('src/server/database', async () => ({
  ...(await import('src/server/database/schema')),
  ...mocks,
}))

const database = new PGlite()
const ownerId = '019d0000-0000-7000-8000-000000000001'
const anotherUserId = '019d0000-0000-7000-8000-000000000002'

beforeAll(async () => {
  await database.exec('create table pomo_users (id uuid primary key)')
  const migration = await readFile(
    new URL('../../../../../drizzle/0018_gifted_jack_murdock.sql', import.meta.url),
    'utf8',
  )
  await database.exec(migration)
  await database.query('insert into pomo_users values ($1), ($2)', [ownerId, anotherUserId])

  const repository = drizzle(database, {casing: 'snake_case'})
  await repository.insert(calendarConnections).values([
    {
      accountLabel: 'Google account',
      encryptedTokens: 'google-tokens',
      provider: 'google',
      providerSubject: 'google-account',
      userId: ownerId,
    },
    {
      accountLabel: 'Outlook account',
      encryptedTokens: 'outlook-tokens',
      provider: 'microsoft',
      providerSubject: 'outlook-account',
      userId: ownerId,
    },
    {
      accountLabel: 'Other Google account',
      encryptedTokens: 'other-tokens',
      provider: 'google',
      providerSubject: 'other-account',
      userId: anotherUserId,
    },
  ])
  mocks.getDatabase.mockReturnValue(repository)
})

afterAll(async () => {
  await database.close()
})

it('should return only the current user’s Google connection from the legacy calendar schema', async () => {
  await expect(calendarRepository.listConnections(ownerId)).resolves.toEqual([
    {
      accountLabel: 'Google account',
      encryptedTokens: 'google-tokens',
      id: expect.any(String),
      provider: 'google',
    },
  ])
})

it('should consume a calendar authorization only once and only for its owner', async () => {
  const now = new Date('2026-12-20T07:00:00Z')
  const stateHash = 'test-oauth-state-hash'
  const redirectUri = 'https://www.pomofi.io/api/calendar/callback/google'
  await calendarRepository.createOauthState({
    codeVerifier: 'test-verifier',
    expiresAt: new Date('2026-12-20T07:10:00Z'),
    provider: 'google',
    redirectUri,
    stateHash,
    userId: ownerId,
  })

  await expect(
    calendarRepository.consumeOauthState('google', stateHash, now, anotherUserId),
  ).resolves.toBeNull()
  const consume = () => calendarRepository.consumeOauthState('google', stateHash, now, ownerId)
  const results = await Promise.all([consume(), consume()])

  expect(results).toContainEqual({codeVerifier: 'test-verifier', redirectUri, userId: ownerId})
  expect(results.filter((result) => result === null)).toHaveLength(1)
})
