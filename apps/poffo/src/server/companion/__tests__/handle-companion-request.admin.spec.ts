/** @vitest-environment node */
import {afterEach, expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import type {CompanionModel} from '../../../companion/model-settings'
import type {CloudCompactionPolicy} from '../../../companion/compaction-policy'
import {DEFAULT_VOICE_SETTINGS, type VoiceSettings} from '../../../companion/voice-settings'

const origin = 'https://poffo.example'
const adminEmail = 'admin@example.test'
const cookie = '__Secure-neon-auth.session_token=test-session'
const modelPath = '/api/v1/admin/model'
const primary = {model: 'gpt-6-luna', provider: 'openai'} as const
const backup = {model: 'gpt-6-test', provider: 'openai'} as const
const chat = {messages: [{content: '안녕', role: 'user'}]}

const setup = (
  email = adminEmail,
  emailVerified = true,
  role = email === adminEmail ? 'admin' : 'user',
  metered = false,
) => {
  let selection: ReadonlyArray<CompanionModel> | null = null
  let compaction: CloudCompactionPolicy | null = null
  let voice = DEFAULT_VOICE_SETTINGS
  const voiceQueue = {
    acquire: vi.fn(),
    read: vi.fn(async () => voice),
    save: vi.fn(async (settings: VoiceSettings) => {
      voice = settings
    }),
  }
  const modelStore = {
    read: vi.fn(async () => ({compaction, priority: selection})),
    save: vi.fn(async (value: ReadonlyArray<CompanionModel> | null) => {
      selection = value
    }),
    saveCompaction: vi.fn(async (value: CloudCompactionPolicy | null) => {
      compaction = value
    }),
  }
  const upstream = vi.fn<typeof fetch>()
  const answer = vi.fn(async (_model: string, _signal?: AbortSignal | null) =>
    Response.json({
      output: [{content: [{text: '안녕하세요', type: 'output_text'}], type: 'message'}],
      status: 'completed',
    }),
  )
  upstream.mockImplementation(async (input, init) => {
    if (String(input).includes('/get-session?')) {
      return Response.json({
        session: {userId: 'account'},
        user: {email, emailVerified, id: 'account', role},
      })
    }
    return answer(JSON.parse(String(init?.body)).model, init?.signal)
  })
  const send = (
    path: string,
    body?: unknown,
    session = cookie,
    caller = origin,
    signal?: AbortSignal,
  ) => {
    const request = new Request(origin + path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {Cookie: session, Origin: caller},
      method: body === undefined ? 'GET' : 'POST',
      signal,
    })
    return handleCompanionRequest(request, {
      clientAddress: '127.0.0.1',
      env: {
        COMPANION_OPENAI_KEY: 'private-test-key',
        NEON_AUTH_BASE_URL: 'https://auth.example.test',
      },
      fetch: upstream,
      modelStore,
      ...(metered
        ? {
            quotaStore: {
              list: async () => ({accounts: [], defaultLimit: 5000, total: 0}),
              read: async () => ({defaultLimit: 5000, override: null, used: 0}),
              reserve: async () => async () => {},
              saveDefault: async () => {},
              saveUser: async () => {},
            },
          }
        : {}),
      rateLimit: async () => true,
      voiceQueue,
    })
  }
  return {answer, modelStore, send, upstream, voiceQueue}
}

afterEach(() => {
  vi.restoreAllMocks()
})

test('should reject an unmetered model and use Luna when an old configuration has no usable model', async () => {
  const {answer, modelStore, send} = setup(adminEmail, true, 'admin', true)
  const legacy = [{model: 'gpt-4.1-mini', provider: 'openai'}] as const
  const rejected = await send(modelPath, {priority: legacy})
  expect(rejected.status).toBe(400)
  expect(await rejected.json()).toEqual({error: 'unmetered_model'})
  expect(modelStore.save).not.toHaveBeenCalled()

  await modelStore.save(legacy)
  expect(await (await send(modelPath)).json()).toMatchObject({
    priority: [primary],
    source: 'environment',
  })
  expect((await send('/api/v1/chat', chat)).status).toBe(200)
  expect(answer).toHaveBeenCalledExactlyOnceWith(primary.model, expect.any(AbortSignal))
})

test('should expose the active model and providers to a verified administrator', async () => {
  const {send} = setup()
  const response = await send(modelPath)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({
    compaction: {method: 'tokens', percent: 65},
    email: adminEmail,
    priority: [primary],
    providers: [{defaultModel: 'gpt-6-luna', id: 'openai'}],
    source: 'environment',
    voice: DEFAULT_VOICE_SETTINGS,
  })
})

test('only an administrator can choose a paid Fish model and save its concurrency ceiling', async () => {
  const {modelStore, send, voiceQueue} = setup()
  const voice = {concurrency: 15, model: 's3-pro'} as const
  const updated = await send(modelPath, {voice})
  expect(updated.status).toBe(200)
  expect(await updated.json()).toMatchObject({priority: [primary], voice})
  expect(await (await send(modelPath)).json()).toMatchObject({voice})
  expect(modelStore.save).not.toHaveBeenCalled()
  expect((await send(modelPath, {voice: {...voice, concurrency: 51}})).status).toBe(400)
  expect(voiceQueue.save).toHaveBeenCalledExactlyOnceWith(voice, expect.any(AbortSignal))

  const member = setup('member@example.test')
  expect((await member.send(modelPath, {voice})).status).toBe(403)
  expect(member.voiceQueue.save).not.toHaveBeenCalled()
})

test('should return the saved compaction policy in the next reply and preserve model priority', async () => {
  const {modelStore, send} = setup()
  const compaction = {method: 'turns', turns: 3}
  const saved = await send(modelPath, {compaction})
  expect(saved.status).toBe(200)
  expect(await saved.json()).toMatchObject({compaction, priority: [primary], source: 'environment'})
  expect(modelStore.save).not.toHaveBeenCalled()
  expect(await (await send('/api/v1/chat', chat)).json()).toMatchObject({compaction})

  const member = setup('member@example.test')
  expect((await member.send(modelPath, {compaction})).status).toBe(403)
  expect(member.modelStore.saveCompaction).not.toHaveBeenCalled()
})

test('should reset compaction to 65 percent independently of the saved model', async () => {
  const {send} = setup()
  await send(modelPath, {priority: [backup, primary]})
  await send(modelPath, {compaction: {method: 'turns', turns: 3}})
  const reset = await send(modelPath, {compaction: null})
  expect(await reset.json()).toMatchObject({
    compaction: {method: 'tokens', percent: 65},
    priority: [backup, primary],
  })
  expect(await (await send('/api/v1/chat', chat)).json()).not.toHaveProperty('compaction')
})

test('should report the effective turn cap for an older compaction setting', async () => {
  const {send} = setup()
  const saved = await send(modelPath, {compaction: {method: 'turns', turns: 1000}})
  const compaction = {method: 'turns', turns: 120}
  expect(saved.status).toBe(200)
  expect(await saved.json()).toMatchObject({compaction})
  expect(await (await send('/api/v1/chat', chat)).json()).toMatchObject({compaction})
})

test.each([
  ['member@example.test', true, cookie, origin, 403],
  [adminEmail, false, cookie, origin, 401],
  [adminEmail, true, '', origin, 401],
  [adminEmail, true, cookie, 'https://other.example', 403],
] as const)(
  'should reject unauthorized writes for %s (%s, %s, %s)',
  async (email, verified, session, caller, status) => {
    const {modelStore, send} = setup(email, verified)
    const response = await send(modelPath, {priority: [primary]}, session, caller)
    expect(response.status).toBe(status)
    expect(modelStore.save).not.toHaveBeenCalled()
    expect(modelStore.read).not.toHaveBeenCalled()
  },
)

test('should apply the first saved model and restore the default when reset', async () => {
  const {send, upstream} = setup()
  const priority = [backup, primary]
  const saved = await send(modelPath, {priority})
  expect(await saved.json()).toMatchObject({priority, source: 'saved'})
  const response = await send('/api/v1/chat', chat)
  expect(response.status).toBe(200)
  expect(upstream).toHaveBeenCalledWith(
    'https://api.openai.com/v1/responses',
    expect.objectContaining({
      body: expect.stringContaining('"model":"gpt-6-test"'),
    }),
  )
  expect(upstream).toHaveBeenCalledTimes(3)
  const reset = await send(modelPath, {priority: null})
  expect(await reset.json()).toMatchObject({
    priority: [primary],
    source: 'environment',
  })
})

test.each([
  {priority: [{model: 'openai/example', provider: 'openrouter'}]},
  {priority: [{model: ' not a model ', provider: 'openai'}]},
  {priority: [primary, primary]},
  {priority: []},
])('should reject invalid or unavailable model priority %j', async ({priority}) => {
  const {modelStore, send} = setup()
  const response = await send(modelPath, {priority})
  expect(response.status).toBe(400)
  expect(modelStore.save).not.toHaveBeenCalled()
})

test('should follow Neon role changes independently of the email address', async () => {
  const demoted = setup(adminEmail, true, 'user')
  expect((await demoted.send(modelPath)).status).toBe(403)
  const promoted = setup('new-admin@example.test', true, 'owner, admin')
  expect((await promoted.send(modelPath)).status).toBe(200)
})

test.each([
  () => new Response(null, {status: 503}),
  () => new Response(null, {status: 429}),
  () => Response.json({output: [], status: 'completed'}),
  () => {
    throw new DOMException('Model timed out', 'TimeoutError')
  },
])('should try the next saved model when the first cannot reply', async (failure) => {
  const {answer, send} = setup()
  await send(modelPath, {priority: [primary, backup]})
  answer.mockImplementationOnce(async () => failure())

  const response = await send('/api/v1/chat', chat)
  expect(response.status).toBe(200)
  expect(answer.mock.calls.map(([model]) => model)).toEqual([primary.model, backup.model])
})

test('should return unavailable once all saved models fail', async () => {
  const {answer, send} = setup()
  await send(modelPath, {priority: [primary, backup]})
  answer.mockImplementation(async () => new Response(null, {status: 503}))
  const response = await send('/api/v1/chat', chat)
  expect(response.status).toBe(503)
  expect(answer).toHaveBeenCalledTimes(2)
})

test.each([
  {
    expected: {reason: 'provider-http-error', upstreamStatus: 503},
    fail: () => new Response('private upstream response', {status: 503}),
  },
  {
    expected: {reason: 'timeout'},
    fail: () => {
      throw new DOMException('private upstream error', 'TimeoutError')
    },
  },
  {
    expected: {reason: 'output-token-limit'},
    fail: () =>
      Response.json({
        incomplete_details: {reason: 'max_output_tokens'},
        output: [],
        status: 'incomplete',
      }),
  },
])(
  'should log the model failure for an unavailable response ($expected.reason)',
  async ({expected, fail}) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const {answer, send} = setup()
    answer.mockImplementationOnce(async () => fail())

    expect((await send('/api/v1/chat', chat)).status).toBe(503)
    expect(warn).toHaveBeenCalledExactlyOnceWith('companion_chat_unavailable', {
      attempts: [
        {
          ...expected,
          elapsedMs: expect.any(Number),
          ...primary,
        },
      ],
      reason: 'model-attempts-failed',
    })
  },
)

test('should stop trying models when the client cancels', async () => {
  const {answer, send} = setup()
  const controller = new AbortController()
  await send(modelPath, {priority: [primary, backup]})
  answer.mockImplementationOnce(async () => {
    controller.abort()
    throw controller.signal.reason
  })
  await send('/api/v1/chat', chat, cookie, origin, controller.signal)
  expect(answer).toHaveBeenCalledTimes(1)
})

test('should deliver visible text when the first model reaches its output token limit', async () => {
  const {answer, send} = setup()
  await send(modelPath, {priority: [primary, backup]})
  answer.mockResolvedValueOnce(
    Response.json({
      incomplete_details: {reason: 'max_output_tokens'},
      output: [{content: [{text: '첫 번째 항목입니다.', type: 'output_text'}], type: 'message'}],
      status: 'incomplete',
    }),
  )

  const response = await send('/api/v1/chat', chat)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({text: '첫 번째 항목입니다.\n\n…'})
  expect(answer).toHaveBeenCalledTimes(1)
})

test('should keep a provider refusal without trying another model', async () => {
  const {answer, send} = setup()
  await send(modelPath, {priority: [primary, backup]})
  answer.mockResolvedValueOnce(
    Response.json({
      output: [{content: [{refusal: '답변할 수 없어요.', type: 'refusal'}], type: 'message'}],
      status: 'completed',
    }),
  )
  const response = await send('/api/v1/chat', chat)
  expect(await response.json()).toEqual({text: '답변할 수 없어요.'})
  expect(answer).toHaveBeenCalledTimes(1)
})

test('should mark the final narrated segment when OpenAI reaches its output limit', async () => {
  const {answer, send} = setup()
  await send(modelPath, {priority: [primary, backup]})
  const parsed = {
    segments: [
      {emotion: 'happy', text: '안녕하세요.'},
      {emotion: null, text: '함께 가요.'},
    ],
  }
  answer.mockResolvedValueOnce(
    Response.json({
      incomplete_details: {reason: 'max_output_tokens'},
      output: [{content: [{text: JSON.stringify(parsed), type: 'output_text'}], type: 'message'}],
      status: 'incomplete',
    }),
  )

  const response = await send('/api/v1/chat', {
    ...chat,
    emotions: [{description: '기쁨', id: 'happy'}],
  })
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    segments: [parsed.segments[0], {emotion: null, text: '함께 가요.…'}],
    text: '안녕하세요. 함께 가요.…',
  })
  expect(answer).toHaveBeenCalledTimes(1)
})
