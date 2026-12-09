/** @vitest-environment node */
import {afterEach, expect, test, vi} from 'vitest'
import type {UserLimit} from '../../../companion/usage-settings'
import {handleCompanionRequest} from '../handle-companion-request'

const origin = 'https://poffo.example'
const usagePath = '/api/v1/admin/usage'
const customer = 'member@example.test'

const setup = (role = 'admin') => {
  let override: UserLimit | null = null
  let defaultLimit = 100
  const quotaStore = {
    list: vi.fn(async () => ({
      accounts: [{email: customer, override: null, used: 3}],
      defaultLimit,
      total: 22,
    })),
    read: vi.fn(async () => ({defaultLimit, override, used: 3})),
    reserve: vi.fn(async () => false),
    saveDefault: vi.fn(async (value: number) => {
      defaultLimit = value
    }),
    saveUser: vi.fn(async (_id: string, value: UserLimit | null) => {
      override = value
    }),
  }
  const upstream = vi.fn<typeof fetch>(async (input) => {
    const {pathname, searchParams} = new URL(String(input))
    if (pathname === '/get-session') {
      return Response.json({
        session: {userId: 'signed-in-account'},
        user: {
          email: 'administrator@example.test',
          emailVerified: true,
          id: 'signed-in-account',
          role,
        },
      })
    }
    if (pathname === '/admin/list-users') {
      expect(searchParams.get('filterField')).toBe('email')
      expect(searchParams.get('filterOperator')).toBe('eq')
      expect(searchParams.get('filterValue')).toBe(customer)
      return Response.json({users: [{email: customer, emailVerified: true, id: 'customer-id'}]})
    }
    throw new Error('Unexpected upstream request')
  })
  vi.stubGlobal('fetch', upstream)
  const request = (path: string, body?: unknown) =>
    handleCompanionRequest(
      new Request(origin + path, {
        body: JSON.stringify(body),
        headers: {Cookie: '__Secure-neon-auth.session_token=test-session', Origin: origin},
        method: body === undefined ? 'GET' : 'POST',
      }),
      {
        clientAddress: '127.0.0.1',
        env: {COMPANION_OPENAI_KEY: 'test-key', NEON_AUTH_BASE_URL: 'https://auth.example.test'},
        quotaStore,
        rateLimit: async () => true,
      },
    )
  return {quotaStore, request, upstream}
}

afterEach(() => vi.unstubAllGlobals())

test('should save the default and resolve account overrides through verified Neon users', async () => {
  const {request, quotaStore} = setup()
  const defaults = await request(usagePath, {action: 'default', limit: 25})
  expect(await defaults.json()).toEqual({account: null, defaultLimit: 25})

  const updated = await request(usagePath, {
    action: 'user',
    email: ' MEMBER@example.test ',
    limit: 0,
  })
  expect(quotaStore.saveUser).toHaveBeenCalledWith('customer-id', 0, expect.any(AbortSignal))
  expect(await updated.json()).toEqual({
    account: {email: customer, override: 0, used: 3},
    defaultLimit: 25,
  })
  const restored = await request(usagePath, {action: 'user', email: customer, limit: null})
  expect(await restored.json()).toMatchObject({account: {override: null}, defaultLimit: 25})
})

test('should reject usage access without the Neon admin role', async () => {
  const {request, quotaStore, upstream} = setup('user')
  const response = await request(usagePath, {action: 'user', email: customer, limit: 'unlimited'})
  expect(response.status).toBe(403)
  expect(quotaStore.saveUser).not.toHaveBeenCalled()
  expect(upstream).toHaveBeenCalledTimes(1)
  expect((await request(`${usagePath}?page=1`)).status).toBe(403)
  expect(quotaStore.list).not.toHaveBeenCalled()
})

test('should list a bounded page of usage by normalized partial email', async () => {
  const {request, quotaStore} = setup()
  const response = await request(`${usagePath}?page=2&q=%20EXAMPLE.TEST%20`)
  expect(await response.json()).toEqual({
    accounts: [{email: customer, override: null, used: 3}],
    defaultLimit: 100,
    total: 22,
  })
  expect(quotaStore.list).toHaveBeenCalledExactlyOnceWith(
    {offset: 20, search: 'example.test'},
    expect.any(AbortSignal),
  )
  expect((await request(`${usagePath}?page=0`)).status).toBe(400)
  expect(quotaStore.list).toHaveBeenCalledTimes(1)
})

test('should check the signed-in account quota before invoking any model', async () => {
  const {request, quotaStore, upstream} = setup('user')
  const response = await request('/api/v1/chat', {messages: [{content: '안녕', role: 'user'}]})
  expect(response.status).toBe(429)
  expect(quotaStore.reserve).toHaveBeenCalledExactlyOnceWith(
    'signed-in-account',
    expect.any(AbortSignal),
  )
  expect(upstream).toHaveBeenCalledTimes(1)
})
