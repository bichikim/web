/** @vitest-environment node */
import {expect, test, vi} from 'vitest'
import type {UserLimit} from '../../../companion/usage-settings'
import {handleCompanionRequest} from '../handle-companion-request'
import type {CompanionMemoryStore, SettleCompanionUsage} from '../types'
import {MEMORY_VECTOR_DIMENSIONS} from '../../../companion/memory'
import type {FishVoiceModel} from '../../../companion/voice-settings'
import {createFishVoiceStream} from '../fish-voice-stream'

vi.mock('../fish-voice-stream', () => ({createFishVoiceStream: vi.fn()}))

const origin = 'https://poffo.example'
const usagePath = '/api/v1/admin/usage'
const customer = 'member@example.test'

const setup = (role = 'admin', fishModel?: FishVoiceModel, memoryStore?: CompanionMemoryStore) => {
  let override: UserLimit | null = null
  let defaultLimit = 100
  const quotaStore = {
    list: vi.fn(async () => ({
      accounts: [{email: customer, override: null, used: 3}],
      defaultLimit,
      total: 22,
    })),
    read: vi.fn(async () => ({defaultLimit, override, used: 3})),
    reserve: vi.fn(async (): Promise<SettleCompanionUsage | null> => null),
    saveDefault: vi.fn(async (value: number) => {
      defaultLimit = value
    }),
    saveUser: vi.fn(async (_id: string, value: UserLimit | null) => {
      override = value
    }),
  }
  const upstream = vi.fn<typeof fetch>(async (input, init) => {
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
    if (pathname === '/v1/responses') {
      const summary = String(init?.body).includes('"name":"poffo_conversation_summary"')
      const text = summary ? JSON.stringify({summary: '서로 인사했다.'}) : '안녕!'
      const answer = {
        model: 'gpt-6-luna',
        output: [{content: [{text, type: 'output_text'}], type: 'message'}],
        status: 'completed',
        usage: {
          input_tokens: 2000,
          input_tokens_details: {cache_write_tokens: 200, cached_tokens: 1000},
          output_tokens: 200,
        },
      }
      if (summary) {
        return Response.json(answer)
      }
      return new Response(
        `data: ${JSON.stringify({response: answer, type: 'response.completed'})}\n\n`,
        {headers: {'Content-Type': 'text/event-stream'}},
      )
    }
    if (pathname === '/v1/embeddings' && memoryStore !== undefined) {
      return Response.json({
        data: [{embedding: Array.from({length: MEMORY_VECTOR_DIMENSIONS}, () => 0.5), index: 0}],
        usage: {prompt_tokens: 50},
      })
    }
    if (pathname === '/v1/tts') {
      return new Response(Uint8Array.of(0, 1))
    }
    throw new Error('Unexpected upstream request')
  })
  const rateLimit = vi.fn(async (_key: string) => true)
  const request = (path: string, body?: unknown, signal?: AbortSignal) =>
    handleCompanionRequest(
      new Request(origin + path, {
        body: JSON.stringify(body),
        headers: {Cookie: '__Secure-neon-auth.session_token=test-session', Origin: origin},
        method: body === undefined ? 'GET' : 'POST',
        signal: signal ?? null,
      }),
      {
        clientAddress: '127.0.0.1',
        env: {
          COMPANION_FISH_KEY: fishModel === undefined ? undefined : 'fish-key',
          COMPANION_FISH_REFERENCE: fishModel === undefined ? undefined : 'YWJj',
          COMPANION_OPENAI_KEY: 'test-key',
          NEON_AUTH_BASE_URL: 'https://auth.example.test',
        },
        fetch: upstream,
        memoryStore,
        quotaStore,
        rateLimit,
        ...(fishModel === undefined
          ? {}
          : {
              voiceQueue: {
                acquire: async () => ({model: fishModel, release: async () => {}}),
                read: vi.fn(),
                save: vi.fn(),
              },
            }),
      },
    )
  return {quotaStore, rateLimit, request, upstream}
}

test('should save the default and resolve account overrides through verified Neon users', async () => {
  const {request, quotaStore} = setup()
  const defaults = await request(usagePath, {action: 'default', limit: 5000})
  expect(await defaults.json()).toEqual({account: null, defaultLimit: 5000})

  const updated = await request(usagePath, {
    action: 'user',
    email: ' MEMBER@example.test ',
    limit: 7500,
  })
  expect(quotaStore.saveUser).toHaveBeenCalledWith('customer-id', 7500, expect.any(AbortSignal))
  expect(await updated.json()).toEqual({
    account: {email: customer, override: 7500, used: 3},
    defaultLimit: 5000,
  })
  const disabled = await request(usagePath, {action: 'user', email: customer, limit: 0})
  expect(await disabled.json()).toMatchObject({account: {override: 0}})
  const restored = await request(usagePath, {action: 'user', email: customer, limit: null})
  expect(await restored.json()).toMatchObject({account: {override: null}, defaultLimit: 5000})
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
  expect(await response.json()).toEqual({error: 'reply_in_progress'})
  expect(quotaStore.reserve).toHaveBeenCalledExactlyOnceWith(
    'signed-in-account',
    expect.any(AbortSignal),
  )
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('should distinguish a depleted PO balance from another reply being in progress', async () => {
  const {request, quotaStore, upstream} = setup('user')
  quotaStore.read.mockResolvedValueOnce({defaultLimit: 5000, override: null, used: 5000})
  const response = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    stream: true,
  })
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({error: 'po_exhausted'})
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('should reject summary generation for an account with a zero PO limit', async () => {
  const {request, quotaStore, upstream} = setup('user')
  quotaStore.read.mockResolvedValueOnce({defaultLimit: 5000, override: 0, used: 0})
  const response = await request('/api/v1/chat', {
    messages: [
      {content: '안녕', role: 'user'},
      {content: '반가워요.', role: 'assistant'},
    ],
    summarize: true,
  })
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({error: 'po_exhausted'})
  expect(quotaStore.reserve).toHaveBeenCalledExactlyOnceWith(
    'signed-in-account',
    expect.any(AbortSignal),
    'summary',
  )
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('should settle actual summary usage separately from a streamed reply and narration', async () => {
  const {request, quotaStore} = setup('user', 's3-pro')
  const settle = vi.fn(async (_cost: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)

  const response = await request('/api/v1/chat', {
    messages: [
      {content: '안녕', role: 'user'},
      {content: '반가워요.', role: 'assistant'},
    ],
    narrate: true,
    stream: true,
    summarize: true,
  })

  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({text: JSON.stringify({summary: '서로 인사했다.'})})
  expect(quotaStore.reserve).toHaveBeenCalledExactlyOnceWith(
    'signed-in-account',
    expect.any(AbortSignal),
    'summary',
  )
  expect(settle).toHaveBeenCalledExactlyOnceWith(2_150_000)
  expect(createFishVoiceStream).not.toHaveBeenCalled()
})

test.each([
  {override: null, remaining: 4999.53, used: 0.47},
  {override: 7500, remaining: 7499.53, used: 0.47},
  {override: 400, remaining: 0, used: 450},
  {override: 'unlimited' as const, remaining: null, used: 0.47},
])(
  'should report the signed-in account’s remaining PO ($override)',
  async ({override, remaining, used}) => {
    const {request, quotaStore} = setup('user')
    quotaStore.read.mockResolvedValueOnce({defaultLimit: 5000, override, used})

    const profile = await request('/api/v1/account')
    expect(await profile.json()).toMatchObject({authenticated: true, po: {remaining}})
    expect(quotaStore.read).toHaveBeenCalledExactlyOnceWith(
      'signed-in-account',
      expect.any(AbortSignal),
    )
  },
)

test('should settle a streamed reply from the reported tokens exactly once', async () => {
  const {request, quotaStore} = setup('user')
  const settle = vi.fn(async (_spent: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)

  const reply = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    stream: true,
  })
  expect(await reply.text()).toContain('안녕!')
  expect(settle).toHaveBeenCalledExactlyOnceWith(2_150_000)
})

test('should reject metered chat after the account reaches its daily attempt limit', async () => {
  const {rateLimit, request, quotaStore, upstream} = setup('user')
  rateLimit.mockImplementation(async (key) => key !== 'chat:account:day:signed-in-account')

  const reply = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    stream: true,
  })

  expect(reply.status).toBe(429)
  expect(rateLimit).toHaveBeenCalledWith('chat:account:day:signed-in-account', 100, 86_400)
  expect(quotaStore.reserve).not.toHaveBeenCalled()
  expect(upstream.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/get-session',
  ])
})

test('should settle a cancelled model stream once when usage was not reported', async () => {
  const {request, quotaStore, upstream} = setup('user')
  const settlement = Promise.withResolvers<void>()
  const settle = vi.fn(async (_spent: number, _unmeteredCancellation?: true) =>
    settlement.resolve(),
  )
  quotaStore.reserve.mockResolvedValueOnce(settle)
  const route = upstream.getMockImplementation()!
  const cancel = vi.fn()
  upstream.mockImplementation(async (url, init) =>
    new URL(String(url)).pathname === '/v1/responses'
      ? new Response(
          new ReadableStream({
            cancel,
            start(controller) {
              const frame = {delta: '안녕!', type: 'response.output_text.delta'}
              controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`))
            },
          }),
          {headers: {'Content-Type': 'text/event-stream'}},
        )
      : route(url, init),
  )

  const reply = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    stream: true,
  })
  const reader = reply.body!.getReader()
  const first = await reader.read()
  expect(new TextDecoder().decode(first.value)).toContain('안녕!')
  await reader.cancel()
  await settlement.promise

  expect(cancel).toHaveBeenCalledOnce()
  expect(settle).toHaveBeenCalledExactlyOnceWith(0, true)
})

test('should release the PO reservation without a charge if cancelled before model dispatch', async () => {
  const {quotaStore, rateLimit, request, upstream} = setup('user')
  const settle = vi.fn(async (_spent: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)
  const stop = new AbortController()
  rateLimit.mockImplementation(async (key) => {
    if (key === 'chat:input:global') {
      stop.abort()
    }
    return true
  })

  const reply = await request(
    '/api/v1/chat',
    {messages: [{content: '안녕', role: 'user'}], stream: true},
    stop.signal,
  )
  expect(await reply.text()).toBe('')
  expect(upstream.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/get-session',
  ])
  expect(settle).toHaveBeenCalledExactlyOnceWith(0)
})

test('should include reported recall embedding tokens in the streamed reply settlement', async () => {
  const memoryStore = {
    applyPending: vi.fn(),
    delete: vi.fn(),
    index: vi.fn(),
    list: vi.fn(),
    nearest: vi.fn().mockResolvedValue([]),
    pending: vi.fn(),
    recent: vi.fn(),
    reconcile: vi.fn(),
    search: vi.fn().mockResolvedValue({hasDueWrites: false, hasVectors: true, matches: []}),
  } satisfies CompanionMemoryStore
  const {request, quotaStore, upstream} = setup('user', undefined, memoryStore)
  const settle = vi.fn(async (_spent: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)

  const reply = await request('/api/v1/chat', {
    messages: [{content: '저장한 내용을 기억해 줘', role: 'user'}],
    stream: true,
  })
  expect(await reply.text()).toContain('안녕!')
  expect(upstream.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/get-session',
    '/v1/embeddings',
    '/v1/responses',
  ])
  expect(memoryStore.nearest).toHaveBeenCalledOnce()
  expect(settle).toHaveBeenCalledExactlyOnceWith(2_160_000)
})

test('charges paid on-demand audio by UTF-8 bytes and leaves free audio uncharged', async () => {
  const {request, quotaStore} = setup('user', 's3-pro')
  const settle = vi.fn(async (_cost: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)
  const paid = await request('/api/v1/voice', {text: '안녕!'})
  expect(await paid.arrayBuffer()).toHaveProperty('byteLength', 2)
  expect(settle).toHaveBeenCalledExactlyOnceWith(1_050_000)

  const free = setup('user', 's3-pro-free')
  expect((await free.request('/api/v1/voice', {text: '안녕!'})).status).toBe(200)
  expect(free.quotaStore.reserve).not.toHaveBeenCalled()
})

test('does not open paid synthesis when the current account has used its PO', async () => {
  const {request, quotaStore, upstream} = setup('user', 's3-pro')
  quotaStore.read.mockResolvedValueOnce({defaultLimit: 0, override: null, used: 0})
  const response = await request('/api/v1/voice', {text: '안녕!'})
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({error: 'po_exhausted'})
  expect(upstream).toHaveBeenCalledOnce()
})

test('combines paid chat narration and model usage in a single settlement', async () => {
  const {request, quotaStore} = setup('user', 's3-pro')
  const settle = vi.fn(async (_cost: number) => {})
  quotaStore.reserve.mockResolvedValueOnce(settle)
  vi.mocked(createFishVoiceStream).mockImplementationOnce(
    (_config, _emotions, _signal, output) => ({
      close: vi.fn(),
      async finish() {
        output.onTextSent?.('안녕! ')
        return true
      },
      resumeSegment: () => undefined,
      update: vi.fn(),
    }),
  )
  const reply = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    narrate: true,
    stream: true,
  })
  expect(await reply.text()).toContain('안녕!')
  expect(quotaStore.reserve).toHaveBeenCalledOnce()
  expect(settle).toHaveBeenCalledExactlyOnceWith(3_350_000)
})

test('keeps the completed text when usage settlement returns a database error', async () => {
  const {request, quotaStore} = setup('user')
  const settle = vi.fn(async () => {
    throw new Error('Database unavailable')
  })
  quotaStore.reserve.mockResolvedValueOnce(settle)
  const response = await request('/api/v1/chat', {
    messages: [{content: '안녕', role: 'user'}],
    stream: true,
  })
  const frames = (await response.text())
    .trim()
    .split('\n')
    .map((frame) => JSON.parse(frame))
  expect(frames).toContainEqual({reply: expect.objectContaining({text: '안녕!'}), type: 'complete'})
  expect(settle).toHaveBeenCalledOnce()
})
