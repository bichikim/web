/** @vitest-environment node */
import {afterEach, expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import type {
  CompanionEnvironment,
  CompanionMemoryStore,
  CompanionRateLimit,
  CompanionRateLimitCheck,
} from '../types'

const origin = 'https://companion.example'
const authUrl = 'https://companion.neonauth.example/neondb/auth'
const cookie = '__Secure-neon-auth.session_token=companion-test-session'
const messages = [{content: '안녕', role: 'user'}]

const setup = (checkRateLimit?: CompanionRateLimitCheck, memoryStore?: CompanionMemoryStore) => {
  const rateLimit = vi.fn<CompanionRateLimit>(async () => true)
  const env: CompanionEnvironment = {
    COMPANION_OPENAI_KEY: 'test-openai-key',
    COMPANION_OPENAI_MODEL: 'test-openai-model',
    COMPANION_OPENROUTER_KEY: 'test-provider-key',
    COMPANION_OPENROUTER_MODEL: 'test/model',
    NEON_AUTH_BASE_URL: authUrl,
  }
  const upstream = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', upstream)
  const send = (path: string, body?: unknown, signedIn = false, options?: RequestInit) => {
    const headers = new Headers(options?.headers ?? {Origin: origin})
    if (signedIn) {
      headers.set('Cookie', cookie)
    }
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json')
    }
    return handleCompanionRequest(
      new Request(origin + path, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers,
        method: options?.method ?? (body === undefined ? 'GET' : 'POST'),
      }),
      {
        ...(checkRateLimit === undefined ? {} : {checkRateLimit}),
        clientAddress: '127.0.0.1',
        env,
        memoryStore,
        rateLimit,
      },
    )
  }
  return {env, rateLimit, send, upstream}
}

afterEach(() => vi.unstubAllGlobals())

test('should request a sign-in code from the dedicated auth instance', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(Response.json({success: true}))
  const response = await send('/api/v1/auth/code', {email: 'USER@example.com'})
  expect(response.status).toBe(204)
  expect(upstream).toHaveBeenCalledExactlyOnceWith(
    `${authUrl}/email-otp/send-verification-otp`,
    expect.objectContaining({
      body: JSON.stringify({email: 'user@example.com', type: 'sign-in'}),
      redirect: 'manual',
    }),
  )
})

const memoryFixtures = () => ({
  delete: vi.fn().mockResolvedValue(undefined),
  index: vi.fn<CompanionMemoryStore['index']>().mockResolvedValue(undefined),
  list: vi.fn().mockResolvedValue({memories: [], nextCursor: null}),
  nearest: vi.fn<CompanionMemoryStore['nearest']>().mockResolvedValue([]),
  pending: vi.fn<CompanionMemoryStore['pending']>().mockResolvedValue([]),
  recent: vi.fn<CompanionMemoryStore['recent']>().mockResolvedValue([]),
  reconcile: vi.fn<CompanionMemoryStore['reconcile']>().mockResolvedValue(undefined),
  save: vi.fn<CompanionMemoryStore['save']>().mockResolvedValue([]),
  search: vi
    .fn<CompanionMemoryStore['search']>()
    .mockResolvedValue({hasVectors: false, matches: []}),
})

const memoriesPath = '/api/v1/account/memories'

test('should list and delete memories for the verified account only', async () => {
  const store = memoryFixtures()
  const {send, upstream} = setup(undefined, store)
  const page = {memories: [{id: '16', text: '차는 무가당을 선호한다.'}], nextCursor: '16'}
  store.list.mockResolvedValueOnce(page)
  upstream.mockImplementation(async () =>
    Response.json({
      session: {userId: 'owner'},
      user: {emailVerified: true, id: 'owner'},
    }),
  )
  const list = await send(`${memoriesPath}?before=20&userId=someone-else`, undefined, true)
  expect(list.status).toBe(200)
  expect(list.headers.get('Cache-Control')).toBe('no-store')
  expect(await list.json()).toEqual(page)
  expect(store.list).toHaveBeenCalledExactlyOnceWith('owner', '20', expect.any(AbortSignal))

  const deletion = await send(`${memoriesPath}?id=16&userId=someone-else`, undefined, true, {
    method: 'DELETE',
  })
  expect(deletion.status).toBe(204)
  expect(store.delete).toHaveBeenCalledExactlyOnceWith('owner', '16', expect.any(AbortSignal))
})

test('should reject unauthenticated and cross-origin memory requests before touching stored data', async () => {
  const store = memoryFixtures()
  const {send, upstream} = setup(undefined, store)
  const list = await send(memoriesPath)
  const deletion = await send(`${memoriesPath}?id=16`, undefined, false, {method: 'DELETE'})
  const crossOrigin = await send(`${memoriesPath}?id=16`, undefined, true, {
    headers: {Origin: 'https://other.example'},
    method: 'DELETE',
  })
  expect([list.status, deletion.status, crossOrigin.status]).toEqual([401, 401, 403])
  expect(upstream).not.toHaveBeenCalled()
  expect(store.list).not.toHaveBeenCalled()
  expect(store.delete).not.toHaveBeenCalled()
})

test('should reject memory IDs outside the database ID range', async () => {
  const store = memoryFixtures()
  const {send, upstream} = setup(undefined, store)
  upstream.mockImplementation(async () =>
    Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
  )
  const list = await send(`${memoriesPath}?before=0`, undefined, true)
  const deletion = await send(`${memoriesPath}?id=9223372036854775808`, undefined, true, {
    method: 'DELETE',
  })
  expect([list.status, deletion.status]).toEqual([400, 400])
  expect(store.list).not.toHaveBeenCalled()
  expect(store.delete).not.toHaveBeenCalled()
})

test('should save only user-grounded memories returned by the same summary call', async () => {
  const store = memoryFixtures()
  const {env, send, upstream} = setup(undefined, store)
  env.COMPANION_OPENAI_MODEL = undefined
  const statement = '포포에서는 앞으로 슈퍼토닉을 GPU로 실행해줘.'
  const source = {at: 1_780_000_000_000, id: '1bd81b5e-f134-4b8d-89e2-9b8017b79994'}
  const candidate = {
    category: 'preference',
    decision: 'new',
    evidence: statement,
    key: 'poffo.tts.backend',
    sourceIndex: 0,
    text: '포포 음성 합성은 슈퍼토닉 GPU를 우선한다.',
  }
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [
        {
          content: [
            {
              text: JSON.stringify({
                memories: [
                  candidate,
                  {...candidate, decision: 'unchanged', key: 'repeated.setting'},
                  {...candidate, decision: 'temporary', key: 'temporary.setting'},
                  {...candidate, evidence: '확인하지 않은 기억', key: 'invalid.quote'},
                  {
                    ...candidate,
                    evidence: '다른 모델을 추천해요.',
                    key: 'invalid.role',
                    sourceIndex: 1,
                  },
                ],
                summary: '음성 합성 설정을 정했다.',
              }),
              type: 'output_text',
            },
          ],
          type: 'message',
        },
      ],
      status: 'completed',
    }),
  )

  const response = await send(
    '/api/v1/chat',
    {
      messages: [
        {content: statement, role: 'user', source},
        {content: '다른 모델을 추천해요.', role: 'assistant'},
      ],
      remember: true,
      summarize: true,
    },
    true,
  )

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    memorySaved: true,
    text: '{"summary":"음성 합성 설정을 정했다."}',
  })
  expect(store.save).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    [
      expect.objectContaining({
        category: candidate.category,
        evidence: statement,
        key: candidate.key,
        observedAt: source.at,
        sourceId: source.id,
        text: candidate.text,
      }),
    ],
    expect.any(AbortSignal),
  )
  const body = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(body.text.format.schema.required).toEqual(['summary', 'memories', 'retirements'])
  expect(upstream).toHaveBeenCalledTimes(2)
})

test('should retire grounded obsolete memories and duplicates without retiring the retained copy', async () => {
  const store = memoryFixtures()
  const {env, send, upstream} = setup(undefined, store)
  env.COMPANION_OPENAI_MODEL = undefined
  const source = {at: 1_780_000_000_000, id: '1bd81b5e-f134-4b8d-89e2-9b8017b79994'}
  const observed = '이전 식물 이름표 프로젝트는 끝났고 앞으로 참고할 필요가 없어.'
  const reference = (id: number, key: string, text: string) => ({
    category: 'project' as const,
    id: String(id),
    key,
    sourceId: source.id,
    text,
  })
  const oldProject = reference(4, 'project.closed', '이전 식물 이름표 프로젝트 진행 중')
  const retained = reference(1, 'primary.preference', '오래 유지한 선호')
  const repeated = reference(2, 'duplicate.preference', '오래 지속된 선호')
  const other = reference(3, 'other.preference', '별개의 선호')
  const filler = Array.from({length: 96}, (_, index) =>
    reference(index + 5, `item.${index}`, '다른 기억'),
  )
  store.recent.mockResolvedValueOnce([oldProject, retained, repeated, other, ...filler])
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [
        {
          content: [
            {
              text: JSON.stringify({
                memories: [],
                retirements: [
                  {
                    evidence: observed,
                    keepKey: null,
                    key: oldProject.key,
                    reason: 'obsolete',
                    sourceIndex: 0,
                  },
                  {
                    evidence: null,
                    keepKey: retained.key,
                    key: repeated.key,
                    reason: 'duplicate',
                    sourceIndex: null,
                  },
                  {
                    evidence: observed,
                    keepKey: null,
                    key: retained.key,
                    reason: 'obsolete',
                    sourceIndex: 0,
                  },
                  {
                    evidence: '사용자가 말하지 않은 내용',
                    keepKey: null,
                    key: other.key,
                    reason: 'obsolete',
                    sourceIndex: 0,
                  },
                ],
                summary: '이전 프로젝트를 종료했다.',
              }),
              type: 'output_text',
            },
          ],
          type: 'message',
        },
      ],
      status: 'completed',
    }),
  )
  const response = await send(
    '/api/v1/chat',
    {
      messages: [
        {content: observed, role: 'user', source},
        {content: '알겠어요.', role: 'assistant'},
      ],
      remember: true,
      summarize: true,
    },
    true,
  )
  expect(await response.json()).toEqual({
    memorySaved: true,
    text: '{"summary":"이전 프로젝트를 종료했다."}',
  })
  expect(store.save).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    [],
    expect.any(AbortSignal),
    [
      {id: oldProject.id, keep: null, sourceId: oldProject.sourceId},
      {
        id: repeated.id,
        keep: {id: retained.id, sourceId: retained.sourceId},
        sourceId: repeated.sourceId,
      },
    ],
  )
  const requested = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(JSON.stringify(requested.input)).toContain('Do not retire a memory based on age')
})

test('should give the reply model only relevant memories recalled for the verified account', async () => {
  const store = memoryFixtures()
  const memory = {
    category: 'preference',
    key: 'poffo.tts.backend',
    text: '슈퍼토닉 GPU를 우선한다.',
  } as const
  store.search.mockResolvedValue({hasVectors: false, matches: [memory]})
  const {send, upstream} = setup(undefined, store)
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [{content: [{text: '슈퍼토닉으로 읽을게요.', type: 'output_text'}], type: 'message'}],
      status: 'completed',
    }),
  )
  const question = [{content: '포포 음성은 뭘 쓰기로 했지?', role: 'user'}]

  const response = await send(
    '/api/v1/chat',
    {messages: question, userId: 'different-account'},
    true,
  )

  expect(await response.json()).toEqual({memoryAvailable: true, text: '슈퍼토닉으로 읽을게요.'})
  expect(store.search).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    question[0]?.content,
    expect.any(AbortSignal),
  )
  const body = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(body.input).toEqual([
    {content: expect.stringContaining('user memory'), role: 'system'},
    {content: expect.stringContaining(memory.text), role: 'assistant'},
    ...question,
  ])
  expect(store.save).not.toHaveBeenCalled()
})

test('should run memory maintenance only with the configured schedule credential', async () => {
  const store = memoryFixtures()
  const {env, rateLimit, upstream} = setup(undefined, store)
  env.CRON_SECRET = 'companion-memory-test-secret'
  const run = (authorization: string) =>
    handleCompanionRequest(
      new Request(`${origin}/api/v1/internal/memory-maintenance`, {headers: {authorization}}),
      {clientAddress: '127.0.0.1', env, memoryStore: store, rateLimit},
    )

  expect((await run('Bearer invalid')).status).toBe(401)
  expect(store.reconcile).not.toHaveBeenCalled()
  expect((await run(`Bearer ${env.CRON_SECRET}`)).status).toBe(200)
  expect(store.reconcile).toHaveBeenCalledTimes(1)
  expect(store.pending).toHaveBeenCalledAfter(store.reconcile)
  expect(upstream).not.toHaveBeenCalled()
})

test.each([
  ['auth:send:ip:hour:127.0.0.1', 15, 3600],
  ['auth:send:cooldown:', 1, 60],
  ['auth:send:hour:', 5, 3600],
  ['auth:send:global:hour', 150, 3600],
] as const)(
  'should reject OTP delivery when the %s limit is reached',
  async (prefix, cap, seconds) => {
    const {rateLimit, send, upstream} = setup()
    rateLimit.mockImplementation(async (key) => !key.startsWith(prefix))
    upstream.mockResolvedValueOnce(new Response(null))
    const response = await send('/api/v1/auth/code', {email: 'user@example.com'})

    expect(response.status).toBe(429)
    expect(rateLimit).toHaveBeenCalledWith(expect.stringContaining(prefix), cap, seconds)
    expect(upstream).not.toHaveBeenCalled()
  },
)

test.each([
  ['fixture.mail+receipt@gmail.com', 'fixturemail+another@googlemail.com', 429],
  ['fixture.mail+receipt@example.com', 'fixturemail+another@example.com', 204],
] as const)(
  'should apply the mailbox delivery policy to %s and %s',
  async (email, other, status) => {
    const {rateLimit, send, upstream} = setup()
    const used = new Set<string>()
    rateLimit.mockImplementation(async (key) => {
      if (!key.startsWith('auth:send:cooldown:')) {
        return true
      }
      const allowed = !used.has(key)
      used.add(key)
      return allowed
    })
    upstream.mockImplementation(async () => new Response(null))

    const first = await send('/api/v1/auth/code', {email})
    const second = await send('/api/v1/auth/code', {email: other})

    expect(first.status).toBe(204)
    expect(second.status).toBe(status)
    if (status === 429) {
      expect(await second.json()).toEqual({error: 'limit', reason: 'recent_code'})
    }
    expect(upstream).toHaveBeenCalledTimes(status === 204 ? 2 : 1)
    expect(upstream).toHaveBeenNthCalledWith(
      1,
      `${authUrl}/email-otp/send-verification-otp`,
      expect.objectContaining({body: JSON.stringify({email, type: 'sign-in'})}),
    )
  },
)

test('should check a submitted OTP independently using the submitted address', async () => {
  const {rateLimit, send, upstream} = setup()
  rateLimit.mockImplementation(async (key) => !key.startsWith('auth:send:'))
  upstream.mockResolvedValueOnce(new Response(null, {headers: {'Set-Cookie': cookie}}))
  const input = {email: 'fixture.mail+receipt@gmail.com', otp: '123456'}
  const response = await send('/api/v1/auth/sign-in', input)

  expect(response.status).toBe(204)
  expect(upstream).toHaveBeenCalledExactlyOnceWith(
    `${authUrl}/sign-in/email-otp`,
    expect.objectContaining({body: JSON.stringify(input)}),
  )
  expect(rateLimit).toHaveBeenCalledTimes(2)
  expect(rateLimit).toHaveBeenCalledWith('auth:ip:127.0.0.1', 5)
  expect(rateLimit).toHaveBeenCalledWith(expect.stringContaining('auth:email:'), 5)
})

test('should return the upstream code delivery wait when present', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(new Response(null, {headers: {'Retry-After': '90'}, status: 429}))
  const response = await send('/api/v1/auth/code', {email: 'user@example.com'})
  expect(response.status).toBe(429)
  expect(response.headers.get('Retry-After')).toBe('90')
  expect(await response.json()).toEqual({error: 'limit'})
})

test('should return the remaining address limit without forwarding another email request', async () => {
  const {send, upstream} = setup(async (key) =>
    key.startsWith('auth:send:hour:') ? {allowed: false, retryAfterSeconds: 600} : {allowed: true},
  )
  const response = await send('/api/v1/auth/code', {email: 'user@example.com'})
  expect(response.status).toBe(429)
  expect(response.headers.get('Retry-After')).toBe('600')
  expect(await response.json()).toEqual({error: 'limit'})
  expect(upstream).not.toHaveBeenCalled()
})

test('should skip recipient and upstream checks when the OTP source is limited', async () => {
  const {rateLimit, send, upstream} = setup()
  rateLimit.mockResolvedValueOnce(false)
  const response = await send('/api/v1/auth/sign-in', {email: 'user@example.com', otp: '123456'})

  expect(response.status).toBe(429)
  expect(rateLimit).toHaveBeenCalledExactlyOnceWith('auth:ip:127.0.0.1', 5)
  expect(upstream).not.toHaveBeenCalled()
})

test('should publish only the login cookie after successful code sign-in', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(
    Response.json(
      {token: 'private-token'},
      {
        headers: {'Set-Cookie': `${cookie}; Domain=example; Path=/auth; Secure; HttpOnly`},
      },
    ),
  )
  const response = await send('/api/v1/auth/sign-in', {email: 'user@example.com', otp: '123456'})
  expect(response.status).toBe(204)
  expect(await response.text()).toBe('')
  expect(response.headers.get('Set-Cookie')).toBe(
    `${cookie}; Path=/api/v1; Secure; HttpOnly; SameSite=Strict`,
  )
})

test('should reject a signed-out chat without calling either provider', async () => {
  const {rateLimit, send, upstream} = setup()
  const response = await send('/api/v1/chat', {messages})
  expect(response.status).toBe(401)
  expect(rateLimit).not.toHaveBeenCalled()
  expect(upstream).not.toHaveBeenCalled()
})

test('should return only the verified email after checking both pre-auth quotas', async () => {
  const {rateLimit, send, upstream} = setup()
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {token: 'private-token', userId: 'companion-user'},
      user: {email: 'user@example.com', emailVerified: true, id: 'companion-user'},
    }),
  )

  const response = await send('/api/v1/account', undefined, true)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({authenticated: true, email: 'user@example.com'})
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(rateLimit.mock.calls).toEqual([
    ['auth:session:ip:127.0.0.1', 60],
    ['auth:session:global', 600],
  ])
  expect(rateLimit).toHaveBeenCalledBefore(upstream)
})

test('should keep an existing account signed in when its session has no email', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )

  const response = await send('/api/v1/account', undefined, true)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({authenticated: true})
})

test.describe.each([
  {body: undefined, path: '/api/v1/account'},
  {body: {messages}, path: '/api/v1/chat'},
  {body: {}, path: '/api/v1/auth/sign-out'},
])('$path pre-auth rate limits', ({body, path}) => {
  test.each(['auth:session:ip:127.0.0.1', 'auth:session:global'])(
    'should reject before forwarding when %s is exhausted',
    async (key) => {
      const {rateLimit, send, upstream} = setup()
      rateLimit.mockImplementation(async (counter) => counter !== key)
      upstream.mockResolvedValueOnce(new Response(null, {status: 401}))

      const response = await send(path, body, true)
      expect(response.status).toBe(429)
      expect(upstream).not.toHaveBeenCalled()
    },
  )
})

test('should clear the local cookie without forwarding a sign-out that has no session', async () => {
  const {rateLimit, send, upstream} = setup()
  upstream.mockResolvedValueOnce(new Response(null))

  const response = await send('/api/v1/auth/sign-out', {})
  expect(response.status).toBe(204)
  expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0')
  expect(rateLimit).not.toHaveBeenCalled()
  expect(upstream).not.toHaveBeenCalled()
})

test('should generate a reply only after verifying a dedicated account session', async () => {
  const {env, rateLimit, send, upstream} = setup()
  env.COMPANION_MODEL_PROVIDER = 'openrouter'
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(Response.json({choices: [{message: {content: '안녕하세요!'}}]}))
  const response = await send('/api/v1/chat', {messages}, true)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({text: '안녕하세요!'})
  expect(rateLimit).toHaveBeenCalledWith('chat:provider:day:openrouter', 1000, 86_400)
  expect(upstream).toHaveBeenNthCalledWith(
    1,
    `${authUrl}/get-session?disableCookieCache=true`,
    expect.objectContaining({headers: expect.any(Headers)}),
  )
  expect(upstream).toHaveBeenNthCalledWith(
    2,
    'https://openrouter.ai/api/v1/chat/completions',
    expect.objectContaining({
      body: expect.stringContaining('"model":"test/model"'),
      method: 'POST',
    }),
  )
})

test('should forward longer cloud history and report the actual OpenAI prompt usage', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_OPENAI_MODEL = undefined
  const history = Array.from({length: 17}, (_, index) => ({
    content: '가'.repeat(1000),
    role: index % 2 === 0 ? 'user' : 'assistant',
  }))
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      model: 'gpt-6-luna',
      output: [{content: [{text: '기록을 읽었어요.', type: 'output_text'}], type: 'message'}],
      status: 'completed',
      usage: {input_tokens: 17_000, output_tokens: 10, total_tokens: 17_010},
    }),
  )

  const response = await send('/api/v1/chat', {messages: history}, true)

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    contextUsage: {contextWindow: 1_050_000, inputTokens: 17_000},
    text: '기록을 읽었어요.',
  })
  expect(JSON.parse(String(upstream.mock.calls[1]?.[1]?.body)).input).toEqual(history)
})

test('should use the OpenRouter context window of the model that actually answered', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_MODEL_PROVIDER = 'openrouter'
  env.COMPANION_OPENROUTER_MODEL = 'openrouter/auto'
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      choices: [{message: {content: '안녕하세요!'}}],
      model: 'test/selected-model',
      usage: {completion_tokens: 36, prompt_tokens: 230},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      data: [
        {context_length: 100_000, id: 'openrouter/auto'},
        {context_length: 32_000, id: 'test/selected-model'},
      ],
    }),
  )

  const response = await send('/api/v1/chat', {messages}, true)

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    contextUsage: {contextWindow: 32_000, inputTokens: 230},
    text: '안녕하세요!',
  })
  expect(upstream).toHaveBeenNthCalledWith(
    3,
    'https://openrouter.ai/api/v1/models',
    expect.anything(),
  )
})

test('should enforce an account rate limit before invoking the model', async () => {
  const {send, upstream, rateLimit} = setup()
  rateLimit.mockImplementation(async (key) => key !== 'chat:account:companion-user')
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  const response = await send('/api/v1/chat', {messages}, true)
  expect(response.status).toBe(429)
  expect(upstream).toHaveBeenCalledTimes(1)
})

test.each([
  ['chat:account:day:companion-user', 100],
  ['chat:provider:day:openai', 1000],
] as const)(
  'should deny a chat before calling the model when %s is exhausted',
  async (key, cap) => {
    const {send, upstream, rateLimit} = setup()
    rateLimit.mockImplementation(async (counter) => counter !== key)
    upstream.mockResolvedValueOnce(
      Response.json({
        session: {userId: 'companion-user'},
        user: {emailVerified: true, id: 'companion-user'},
      }),
    )
    upstream.mockResolvedValueOnce(
      Response.json({
        output: [{content: [{text: '안녕', type: 'output_text'}], type: 'message'}],
        status: 'completed',
      }),
    )

    const response = await send('/api/v1/chat', {messages}, true)
    expect(response.status).toBe(429)
    expect(rateLimit).toHaveBeenCalledWith(key, cap, 86_400)
    expect(upstream).toHaveBeenCalledTimes(1)
  },
)

test('should reject an expired or foreign session before invoking the model', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(Response.json(null))
  const response = await send('/api/v1/chat', {messages}, true)
  expect(response.status).toBe(401)
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('should reject a cross-origin sign-in request', async () => {
  const {env, upstream} = setup()
  const request = new Request(`${origin}/api/v1/auth/sign-in`, {
    body: JSON.stringify({email: 'user@example.com', otp: '123456'}),
    headers: {'Content-Type': 'application/json', Origin: 'https://unrelated.example'},
    method: 'POST',
  })
  const response = await handleCompanionRequest(request, {
    clientAddress: '127.0.0.1',
    env,
    rateLimit: vi.fn(),
  })
  expect(response.status).toBe(403)
  expect(upstream).not.toHaveBeenCalled()
})

test.each([
  {expectedModel: 'gpt-6-luna', model: undefined, reasoning: {effort: 'none'}},
  {expectedModel: 'test-openai-model', model: 'test-openai-model', reasoning: undefined},
])(
  'should call OpenAI with $expectedModel and return only output text',
  async ({expectedModel, model, reasoning}) => {
    const {env, send, upstream} = setup()
    env.COMPANION_OPENAI_MODEL = model
    upstream.mockResolvedValueOnce(
      Response.json({
        session: {userId: 'companion-user'},
        user: {emailVerified: true, id: 'companion-user'},
      }),
    )
    upstream.mockResolvedValueOnce(
      Response.json({
        output: [
          {type: 'reasoning'},
          {content: [{text: '안녕하세요!', type: 'output_text'}], type: 'message'},
        ],
        status: 'completed',
      }),
    )
    const response = await send('/api/v1/chat', {messages}, true)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({text: '안녕하세요!'})
    expect(upstream).toHaveBeenCalledTimes(2)
    expect(upstream).toHaveBeenLastCalledWith(
      'https://api.openai.com/v1/responses',
      expect.objectContaining({
        body: JSON.stringify({
          input: messages,
          max_output_tokens: 384,
          model: expectedModel,
          reasoning,
          store: false,
        }),
        headers: expect.objectContaining({Authorization: 'Bearer test-openai-key'}),
      }),
    )
  },
)

test('should give the model emotion descriptions and return neutral and validated segments', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_OPENAI_MODEL = undefined
  const emotions = [
    {
      description: '좋은 소식이나 성취가 기쁜 상황',
      examples: '잘됐어요, 축하해요!',
      id: 'joy',
    },
  ]
  const segments = [
    {emotion: 'joy', text: '잘됐어요!'},
    {emotion: null, text: '결과를 저장했습니다.'},
    {emotion: 'unknown', text: '내일 다시 볼 수 있어요.'},
  ]
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [
        {
          content: [{text: JSON.stringify({segments}), type: 'output_text'}],
          type: 'message',
        },
      ],
      status: 'completed',
    }),
  )
  const response = await send('/api/v1/chat', {emotions, messages}, true)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    segments: [segments[0], segments[1], {...segments[2], emotion: null}],
    text: '잘됐어요! 결과를 저장했습니다. 내일 다시 볼 수 있어요.',
  })
  const requestBody = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  const prompt = requestBody.input
  expect(prompt[0]).toMatchObject({
    content: expect.stringContaining(emotions[0]?.description),
    role: 'system',
  })
  expect(prompt[1]).toEqual(messages[0])
  expect(requestBody.text.format).toMatchObject({
    name: 'poffo_narration',
    schema: {
      properties: {
        segments: {
          items: {
            properties: {emotion: {enum: ['joy', null]}},
            required: ['text', 'emotion'],
          },
        },
      },
      required: ['segments'],
    },
    strict: true,
    type: 'json_schema',
  })
  expect(upstream).toHaveBeenCalledTimes(2)
})

test('should summarize earlier exchanges without charging the foreground chat allowance', async () => {
  const {env, rateLimit, send, upstream} = setup()
  env.COMPANION_OPENAI_MODEL = undefined
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [
        {
          content: [{text: '{"summary":"사용자는 서울에 산다."}', type: 'output_text'}],
          type: 'message',
        },
      ],
      status: 'completed',
    }),
  )
  const history = [
    {content: '서울에 살아요.', role: 'user'},
    {content: '알겠어요.', role: 'assistant'},
  ]
  const response = await send(
    '/api/v1/chat',
    {
      messages: history,
      summarize: true,
      summary: '사용자가 한국어로 대화한다.',
    },
    true,
  )

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({text: '{"summary":"사용자는 서울에 산다."}'})
  expect(rateLimit).toHaveBeenCalledWith(
    expect.stringContaining('chat:summary:account:'),
    expect.any(Number),
  )
  expect(rateLimit).not.toHaveBeenCalledWith('chat:account:companion-user', expect.any(Number))
  const body = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(body.text.format).toMatchObject({
    name: 'poffo_conversation_summary',
    strict: true,
    type: 'json_schema',
  })
  expect(body.input).toEqual([
    {content: expect.stringContaining('Summarize the earlier conversation'), role: 'system'},
    {content: expect.stringContaining('사용자가 한국어로 대화한다.'), role: 'assistant'},
    ...history,
    {content: expect.stringContaining('merged conversation summary'), role: 'user'},
  ])
})

test('should give the reply model the summary followed by the latest exchanges', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    Response.json({
      output: [{content: [{text: '서울이에요.', type: 'output_text'}], type: 'message'}],
      status: 'completed',
    }),
  )

  const response = await send('/api/v1/chat', {messages, summary: '사용자는 서울에 산다.'}, true)

  expect(response.status).toBe(200)
  const body = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(body.input).toEqual([
    {content: expect.stringContaining('사용자는 서울에 산다.'), role: 'assistant'},
    ...messages,
  ])
})

test('should clear the companion cookie after upstream sign-out', async () => {
  const {send, upstream} = setup()
  upstream.mockResolvedValueOnce(Response.json({success: true}))
  const response = await send('/api/v1/auth/sign-out', {}, true)
  expect(response.status).toBe(204)
  expect(response.headers.get('Set-Cookie')).toContain('Path=/api/v1; Max-Age=0')
  expect(upstream).toHaveBeenCalledExactlyOnceWith(
    `${authUrl}/sign-out`,
    expect.objectContaining({
      headers: expect.any(Headers),
      method: 'POST',
    }),
  )
})
