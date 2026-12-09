/** @vitest-environment node */
import {afterEach, expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import type {CompanionEnvironment, CompanionRateLimit, CompanionRateLimitCheck} from '../types'

const origin = 'https://companion.example'
const authUrl = 'https://companion.neonauth.example/neondb/auth'
const cookie = '__Secure-neon-auth.session_token=companion-test-session'
const messages = [{content: '안녕', role: 'user'}]

const setup = (checkRateLimit?: CompanionRateLimitCheck) => {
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
  const send = (path: string, body?: unknown, signedIn = false) => {
    const headers = new Headers({Origin: origin})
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
        method: body === undefined ? 'GET' : 'POST',
      }),
      {
        ...(checkRateLimit === undefined ? {} : {checkRateLimit}),
        clientAddress: '127.0.0.1',
        env,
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
