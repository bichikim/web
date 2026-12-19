/** @vitest-environment node */
import {decode} from '@msgpack/msgpack'
import {expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import {MAXIMUM_CONTEXT_TURNS} from '../../../companion/conversation-archive'
import type {
  CompanionConversationStore,
  CompanionEnvironment,
  CompanionMemoryStore,
  CompanionOptions,
  CompanionOtpDispatch,
  CompanionRateLimit,
  CompanionRateLimitCheck,
  CompanionVoiceCatalog,
  CompanionVoiceQueue,
} from '../types'

const origin = 'https://companion.example'
const authUrl = 'https://companion.neonauth.example/neondb/auth'
const cookie = '__Secure-neon-auth.session_token=companion-test-session'
const messages = [{content: '안녕', role: 'user'}]
const plainSpeech = {
  content: expect.stringContaining('Do not use code, Markdown formatting, or raw URLs.'),
  role: 'system',
}

const setup = (
  checkRateLimit?: CompanionRateLimitCheck,
  memoryStore?: CompanionMemoryStore,
  conversationStore?: CompanionConversationStore,
  otpDispatch?: CompanionOtpDispatch,
  voiceCatalog?: CompanionVoiceCatalog,
  sessionAdmission?: CompanionOptions['sessionAdmission'],
) => {
  const rateLimit = vi.fn<CompanionRateLimit>(async () => true)
  const env: CompanionEnvironment = {
    COMPANION_OPENAI_KEY: 'test-openai-key',
    COMPANION_OPENAI_MODEL: 'test-openai-model',
    COMPANION_OPENROUTER_KEY: 'test-provider-key',
    COMPANION_OPENROUTER_MODEL: 'test/model',
    NEON_AUTH_BASE_URL: authUrl,
  }
  const upstream = vi.fn<typeof fetch>()
  const work: Promise<void>[] = []
  const release = vi.fn(async () => {})
  const voiceQueue = {
    acquire: vi.fn<CompanionVoiceQueue['acquire']>(async () => ({model: 's3-pro-free', release})),
    read: vi.fn<CompanionVoiceQueue['read']>(),
    save: vi.fn<CompanionVoiceQueue['save']>(),
  }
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
        conversationStore,
        defer: (task) => {
          work.push(task)
        },
        env,
        fetch: upstream,
        memoryStore,
        otpDispatch: otpDispatch ?? {
          cancel: async () => {},
          claim: async (entry) =>
            entry === undefined
              ? {kind: 'empty'}
              : {email: entry.email, id: '1', kind: 'dispatch', origin: entry.origin},
          finish: async () => {},
          stats: async () => ({}),
        },
        rateLimit,
        sessionAdmission,
        voiceCatalog,
        voiceQueue,
      },
    )
  }
  return {env, rateLimit, release, send, upstream, voiceQueue, work}
}

test('uses each handler’s upstream transport independently for concurrent requests', async () => {
  const first = setup()
  const second = setup()
  first.upstream.mockResolvedValue(
    Response.json({
      session: {userId: 'first'},
      user: {email: 'first@example.test', emailVerified: true, id: 'first'},
    }),
  )
  second.upstream.mockImplementation(async () =>
    Response.json({
      session: {userId: 'second'},
      user: {email: 'second@example.test', emailVerified: true, id: 'second'},
    }),
  )
  const replies = await Promise.all([
    first.send('/api/v1/account', undefined, true),
    second.send('/api/v1/account', undefined, true),
  ])
  expect(await Promise.all(replies.map((reply) => reply.json()))).toEqual([
    {authenticated: true, email: 'first@example.test'},
    {authenticated: true, email: 'second@example.test'},
  ])
  expect(first.upstream).toHaveBeenCalledOnce()
  expect(second.upstream).toHaveBeenCalledOnce()
})

test('rejects oversized turn histories before starting a model request', async () => {
  const {send, upstream} = setup()
  const longest = Array.from({length: MAXIMUM_CONTEXT_TURNS * 2 + 1}, (_, index) => ({
    content: '안녕',
    role: index % 2 === 0 ? 'user' : 'assistant',
  }))
  const session = {session: {userId: 'member'}, user: {emailVerified: true, id: 'member'}}
  upstream.mockImplementation(async (url) =>
    String(url).startsWith(authUrl) ? Response.json(session) : Response.json({}, {status: 418}),
  )

  const oversized = await send(
    '/api/v1/chat',
    {messages: [...longest, {content: '답변', role: 'assistant'}, {content: '다음', role: 'user'}]},
    true,
  )
  expect(oversized.status).toBe(400)
  expect(upstream).toHaveBeenCalledTimes(1)
  const supported = await send('/api/v1/chat', {messages: longest}, true)
  expect(supported.status).toBe(503)
  expect(upstream.mock.calls.some(([url]) => !String(url).startsWith(authUrl))).toBe(true)
})

test('should synthesize only authenticated preview speech with the free Fish model', async () => {
  const {env, release, send, upstream, voiceQueue} = setup()
  const path = '/api/v1/voice'
  const body = {text: ' 안녕하세요! '}
  expect((await send(path, body, true)).status).toBe(404)
  env.COMPANION_FISH_KEY = 'test-preview-voice-key'
  env.COMPANION_FISH_REFERENCE = 'YWJj'
  expect((await send(path, body)).status).toBe(401)
  expect(upstream).not.toHaveBeenCalled()
  expect(voiceQueue.acquire).not.toHaveBeenCalled()
  const pcm = Uint8Array.of(0, 1, 2, 3)
  upstream
    .mockResolvedValueOnce(
      Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
    )
    .mockResolvedValueOnce(new Response(pcm))
  const response = await send(path, body, true)
  expect(response.status).toBe(200)
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(pcm)
  const [url, request] = upstream.mock.calls[1] ?? []
  expect(url).toBe('https://api.fish.audio/v1/tts')
  expect(new Headers(request?.headers).get('model')).toBe('s3-pro-free')
  expect(decode(new Uint8Array(request?.body as Uint8Array))).toMatchObject({
    format: 'pcm',
    references: [{audio: Uint8Array.of(97, 98, 99)}],
    text: '안녕하세요!',
  })
  expect(release).toHaveBeenCalledOnce()
})

test('keeps Fish IDs private and resolves an enabled app voice for standalone synthesis', async () => {
  const id = '24e3a3f9-59b2-4b49-93f1-3f08f4b0f172'
  const referenceId = 'registered-fish-voice'
  const catalog = {
    read: vi.fn<CompanionVoiceCatalog['read']>().mockResolvedValue({
      defaultVoiceProfileId: null,
      voices: [
        {enabled: true, id, name: '하린', referenceId},
        {
          enabled: false,
          id: 'dbecec48-64af-4b8a-94c7-da7132810dfa',
          name: '숨긴 목소리',
          referenceId: 'hidden',
        },
      ],
    }),
    resolve: vi.fn<CompanionVoiceCatalog['resolve']>().mockResolvedValue(referenceId),
    update: vi.fn<CompanionVoiceCatalog['update']>(),
  }
  const {env, send, upstream} = setup(undefined, undefined, undefined, undefined, catalog)
  env.COMPANION_FISH_KEY = 'test-fish-key'
  upstream.mockImplementation(async (url) =>
    url === 'https://api.fish.audio/v1/tts'
      ? new Response(Uint8Array.of(0, 1))
      : Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
  )

  const path = '/api/v1/voice'
  expect((await send(path)).status).toBe(401)
  expect(await (await send(path, undefined, true)).json()).toEqual({
    defaultVoiceProfileId: id,
    voices: [{id, name: '하린'}],
  })
  const response = await send(path, {text: '안녕하세요.', voiceProfileId: id}, true)
  expect(response.status).toBe(200)
  await response.arrayBuffer()
  expect(catalog.resolve).toHaveBeenCalledExactlyOnceWith(id, false, expect.any(AbortSignal))
  const sent = upstream.mock.calls.find(([url]) => url === 'https://api.fish.audio/v1/tts')?.[1]
    ?.body
  const payload = decode(new Uint8Array(sent as Uint8Array))
  expect(payload).toMatchObject({reference_id: referenceId, text: '안녕하세요.'})
  expect(payload).not.toHaveProperty('references')
  expect((await send(path, {text: '안녕하세요.', voiceProfileId: referenceId}, true)).status).toBe(
    400,
  )
})

test('allows only a verified admin to register a voice', async () => {
  const catalog = {
    read: vi
      .fn<CompanionVoiceCatalog['read']>()
      .mockResolvedValue({defaultVoiceProfileId: null, voices: []}),
    resolve: vi.fn<CompanionVoiceCatalog['resolve']>(),
    update: vi.fn<CompanionVoiceCatalog['update']>().mockResolvedValue(true),
  }
  const {send, upstream} = setup(undefined, undefined, undefined, undefined, catalog)
  const path = '/api/v1/admin/voice-catalog'
  const draft = {action: 'register', name: '하린', referenceId: 'registered-fish-voice'}
  const session = (role: string) =>
    Response.json({
      session: {userId: 'owner'},
      user: {email: 'owner@example.test', emailVerified: true, id: 'owner', role},
    })
  upstream
    .mockResolvedValueOnce(session('user'))
    .mockResolvedValueOnce(session('admin'))
    .mockResolvedValueOnce(session('admin'))
  expect((await send(path, draft)).status).toBe(401)
  expect((await send(path, draft, true)).status).toBe(403)
  expect((await send(path, {...draft, referenceId: '../invalid'}, true)).status).toBe(400)
  expect(catalog.update).not.toHaveBeenCalled()
  expect((await send(path, draft, true)).status).toBe(200)
  expect(catalog.update).toHaveBeenCalledExactlyOnceWith(draft, expect.any(AbortSignal))
})

test('uses the admitted paid model and releases the voice slot when the client stops reading', async () => {
  const {env, release, send, upstream, voiceQueue} = setup()
  env.COMPANION_FISH_KEY = 'test-preview-voice-key'
  env.COMPANION_FISH_REFERENCE = 'YWJj'
  voiceQueue.acquire.mockResolvedValueOnce({model: 's3-pro', release})
  const cancel = vi.fn()
  const audio = new ReadableStream<Uint8Array>({
    cancel,
    start: (output) => output.enqueue(Uint8Array.of(0, 1)),
  })
  upstream
    .mockResolvedValueOnce(
      Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
    )
    .mockResolvedValueOnce(new Response(audio))

  const response = await send('/api/v1/voice', {text: '안녕하세요!'}, true)
  expect(response.status).toBe(200)
  expect(new Headers(upstream.mock.calls[1]?.[1]?.headers).get('model')).toBe('s3-pro')
  expect(release).not.toHaveBeenCalled()
  await response.body?.cancel()
  expect(cancel).toHaveBeenCalledOnce()
  expect(release).toHaveBeenCalledOnce()
})

test('should return a voice-only limit response when no shared slot becomes available', async () => {
  const {env, send, upstream, voiceQueue} = setup()
  env.COMPANION_FISH_KEY = 'test-preview-voice-key'
  env.COMPANION_FISH_REFERENCE = 'YWJj'
  voiceQueue.acquire.mockResolvedValueOnce(null)
  upstream.mockResolvedValueOnce(
    Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
  )

  const response = await send('/api/v1/voice', {text: '안녕하세요!'}, true)
  expect(response.status).toBe(429)
  expect(upstream).toHaveBeenCalledOnce()
})

test('should access archived conversations only under the authenticated account', async () => {
  const generation = '00000000-0000-4000-8000-000000000000'
  const page = {context: [], generation, nextCursor: null, summary: null, through: null, turns: []}
  const store = {
    commitSummary: vi.fn().mockResolvedValue(null),
    open: vi.fn().mockResolvedValue(page),
    page: vi.fn().mockResolvedValue(null),
    reset: vi.fn().mockResolvedValue(null),
    rooms: vi.fn<CompanionConversationStore['rooms']>(),
    write: vi.fn().mockResolvedValue('1'),
  } satisfies CompanionConversationStore
  const {send, upstream} = setup(undefined, undefined, store)
  upstream.mockImplementation(async () =>
    Response.json({
      session: {userId: 'owner'},
      user: {emailVerified: true, id: 'owner'},
    }),
  )
  const path = '/api/v1/account/conversation?character=ash&userId=spoofed'
  expect((await send(path)).status).toBe(401)
  expect(
    (
      await send(path, undefined, true, {
        headers: {Origin: 'https://other.example'},
        method: 'DELETE',
      })
    ).status,
  ).toBe(403)
  expect(store.open).not.toHaveBeenCalled()
  expect(store.reset).not.toHaveBeenCalled()

  const loaded = await send(path, undefined, true)
  expect(loaded.headers.get('Cache-Control')).toBe('no-store')
  expect(await loaded.json()).toEqual(page)
  expect(store.open).toHaveBeenCalledExactlyOnceWith('owner', 'ash', expect.any(AbortSignal))
  expect(
    (await send(`${path}&before=9223372036854775808&generation=${generation}`, undefined, true))
      .status,
  ).toBe(400)
  expect((await send(`${path}&before=26&generation=${generation}`, undefined, true)).status).toBe(
    409,
  )
  expect(store.page).toHaveBeenCalledExactlyOnceWith(
    'owner',
    'ash',
    {before: '26', generation},
    expect.any(AbortSignal),
  )
  expect(
    (await send(`${path}&generation=${generation}`, undefined, true, {method: 'DELETE'})).status,
  ).toBe(409)
  expect(store.reset).toHaveBeenCalledExactlyOnceWith(
    'owner',
    'ash',
    generation,
    expect.any(AbortSignal),
  )
})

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
  applyPending: vi.fn<CompanionMemoryStore['applyPending']>().mockResolvedValue([]),
  delete: vi.fn().mockResolvedValue(undefined),
  index: vi.fn<CompanionMemoryStore['index']>().mockResolvedValue(undefined),
  list: vi.fn().mockResolvedValue({memories: [], nextCursor: null}),
  nearest: vi.fn<CompanionMemoryStore['nearest']>().mockResolvedValue([]),
  pending: vi.fn<CompanionMemoryStore['pending']>().mockResolvedValue([]),
  recent: vi.fn<CompanionMemoryStore['recent']>().mockResolvedValue([]),
  reconcile: vi.fn<CompanionMemoryStore['reconcile']>().mockResolvedValue(undefined),
  search: vi
    .fn<CompanionMemoryStore['search']>()
    .mockResolvedValue({hasDueWrites: false, hasVectors: false, matches: []}),
})

const conversationFixtures = () => ({
  commitSummary: vi.fn<CompanionConversationStore['commitSummary']>().mockResolvedValue('1'),
  open: vi.fn<CompanionConversationStore['open']>(),
  page: vi.fn<CompanionConversationStore['page']>(),
  reset: vi.fn<CompanionConversationStore['reset']>(),
  rooms: vi.fn<CompanionConversationStore['rooms']>(),
  write: vi.fn<CompanionConversationStore['write']>(),
})

const memoriesPath = '/api/v1/account/memories'

test('lists account rooms and permits only a second room on the free plan', async () => {
  const store = conversationFixtures()
  const {send, upstream} = setup(undefined, undefined, store)
  const original = {id: 'ash', number: 1}
  const second = {id: 'room:2:fixture', number: 2}
  store.rooms.mockResolvedValueOnce({limit: 2, rooms: [original]})
  store.rooms.mockResolvedValueOnce({limit: 2, rooms: [original, second]})
  upstream.mockImplementation(async () =>
    Response.json({session: {userId: 'owner'}, user: {emailVerified: true, id: 'owner'}}),
  )

  const path = '/api/v1/account/conversation'
  expect(await (await send(`${path}?character=ash&rooms=true`, undefined, true)).json()).toEqual({
    limit: 2,
    rooms: [original],
  })
  expect(
    await (
      await send(path, {characterId: 'ash', number: 2, operation: 'create-room'}, true)
    ).json(),
  ).toEqual({limit: 2, rooms: [original, second]})
  expect(
    (await send(path, {characterId: 'ash', number: 3, operation: 'create-room'}, true)).status,
  ).toBe(409)
  expect(
    (await send(path, {characterId: second.id, number: 2, operation: 'create-room'}, true)).status,
  ).toBe(400)
  expect(store.rooms).toHaveBeenCalledTimes(2)
  expect(store.rooms).toHaveBeenNthCalledWith(1, 'owner', 'ash', undefined, expect.any(AbortSignal))
  expect(store.rooms).toHaveBeenNthCalledWith(2, 'owner', 'ash', 2, expect.any(AbortSignal))
})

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

test('should publish the summary while the same call’s grounded memories wait for storage', async () => {
  const store = memoryFixtures()
  const archive = conversationFixtures()
  const write = Promise.withResolvers<[]>()
  store.applyPending.mockReturnValueOnce(write.promise)
  const {env, send, upstream, work} = setup(undefined, store, archive)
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
    text: '{"summary":"음성 합성 설정을 정했다."}',
  })
  expect(archive.commitSummary).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    {
      anchor: source.id,
      batch: {
        memories: [
          {
            category: candidate.category,
            evidence: statement,
            key: candidate.key,
            observedAt: source.at,
            sourceId: source.id,
            text: candidate.text,
          },
        ],
        retirements: [],
      },
      previous: undefined,
      text: '음성 합성 설정을 정했다.',
    },
    expect.any(AbortSignal),
  )
  expect(store.applyPending).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    expect.any(AbortSignal),
  )
  expect(work).toHaveLength(1)
  write.reject(new Error('Temporary write failure'))
  await Promise.all(work)
  const body = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(body.text.format.schema.required).toEqual([
    'summary',
    'memories',
    'duplicates',
    'obsolete',
  ])
  expect(upstream).toHaveBeenCalledTimes(2)
})

test('should apply both memory reviews in one compaction and retain the important copy', async () => {
  const store = memoryFixtures()
  const archive = conversationFixtures()
  const {env, send, upstream} = setup(undefined, store, archive)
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
                duplicates: [{keepKey: retained.key, key: repeated.key}],
                memories: [],
                obsolete: [
                  {
                    evidence: observed,
                    key: oldProject.key,
                    sourceIndex: 0,
                  },
                  {
                    evidence: observed,
                    key: retained.key,
                    sourceIndex: 0,
                  },
                  {
                    evidence: '사용자가 말하지 않은 내용',
                    key: other.key,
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
    text: '{"summary":"이전 프로젝트를 종료했다."}',
  })
  expect(archive.commitSummary).toHaveBeenCalledExactlyOnceWith(
    'companion-user',
    {
      anchor: source.id,
      batch: {
        memories: [],
        retirements: [
          {
            id: repeated.id,
            keep: {id: retained.id, sourceId: retained.sourceId},
            sourceId: repeated.sourceId,
          },
          {id: oldProject.id, keep: null, sourceId: oldProject.sourceId},
        ],
      },
      previous: undefined,
      text: '이전 프로젝트를 종료했다.',
    },
    expect.any(AbortSignal),
  )
  const requested = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body))
  expect(JSON.stringify(requested.input)).toContain('Do not retire a memory based on age')
  expect(JSON.stringify(requested.input)).toContain('complete both reviews')
  expect(upstream).toHaveBeenCalledTimes(2)
})

test('should give the reply model only relevant memories recalled for the verified account', async () => {
  const store = memoryFixtures()
  const memory = {
    category: 'preference',
    key: 'poffo.tts.backend',
    text: '슈퍼토닉 GPU를 우선한다.',
  } as const
  store.search.mockResolvedValue({hasDueWrites: false, hasVectors: false, matches: [memory]})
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
})

test.each([false, true])(
  'retries memory writes during chat only when due work exists (%s)',
  async (hasDueWrites) => {
    const store = memoryFixtures()
    const search = {hasDueWrites, hasVectors: false, matches: []}
    store.search.mockResolvedValue(search)
    const {send, upstream, work} = setup(undefined, store)
    upstream.mockResolvedValueOnce(
      Response.json({
        session: {userId: 'member'},
        user: {emailVerified: true, id: 'member'},
      }),
    )
    upstream.mockResolvedValueOnce(
      Response.json({
        output: [{content: [{text: '안녕!', type: 'output_text'}], type: 'message'}],
        status: 'completed',
      }),
    )
    const response = await send('/api/v1/chat', {messages}, true)
    expect(response.status).toBe(200)
    await Promise.all(work)
    expect(store.search).toHaveBeenCalledOnce()
    expect(store.applyPending).toHaveBeenCalledTimes(Number(hasDueWrites))
  },
)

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
  ['auth:send:ip:127.0.0.1', 5, undefined],
  ['auth:send:ip:hour:127.0.0.1', 15, 3600],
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
    const used = new Set<string>()
    const {send, upstream} = setup(undefined, undefined, undefined, {
      cancel: async () => {},
      claim: async (entry) => {
        if (entry === undefined) {
          return {kind: 'empty'}
        }
        if (used.has(entry.mailbox)) {
          return {kind: 'limit', retryAfterSeconds: 60}
        }
        used.add(entry.mailbox)
        return {email: entry.email, id: '1', kind: 'dispatch', origin: entry.origin}
      },
      finish: async () => {},
      stats: async () => ({}),
    })
    upstream.mockImplementation(async () => new Response(null))

    const first = await send('/api/v1/auth/code', {email})
    const second = await send('/api/v1/auth/code', {email: other})

    expect(first.status).toBe(204)
    expect(second.status).toBe(status)
    if (status === 429) {
      expect(await second.json()).toEqual({error: 'limit'})
    }
    expect(upstream).toHaveBeenCalledTimes(status === 204 ? 2 : 1)
    expect(upstream).toHaveBeenNthCalledWith(
      1,
      `${authUrl}/email-otp/send-verification-otp`,
      expect.objectContaining({body: JSON.stringify({email, type: 'sign-in'})}),
    )
  },
)

test('should retry a failed email delivery and recognize a code only after a successful send', async () => {
  let sent = false
  const finish = vi.fn<CompanionOtpDispatch['finish']>(async (_id, delivered) => {
    sent = delivered
  })
  const delivery: CompanionOtpDispatch = {
    cancel: async () => {},
    claim: async (entry) => {
      if (entry === undefined) {
        return {kind: 'empty'}
      }
      return sent
        ? {kind: 'recent_code', retryAfterSeconds: 45}
        : {email: entry.email, id: '1', kind: 'dispatch', origin: entry.origin}
    },
    finish,
    stats: async () => ({}),
  }
  const {send, upstream} = setup(undefined, undefined, undefined, delivery)
  upstream.mockResolvedValueOnce(new Response(null, {status: 503}))
  upstream.mockResolvedValueOnce(new Response(null, {status: 204}))
  const input = {email: 'user@example.com'}
  expect((await send('/api/v1/auth/code', input)).status).toBe(503)
  expect((await send('/api/v1/auth/code', input)).status).toBe(204)
  const recent = await send('/api/v1/auth/code', input)
  expect(recent.status).toBe(429)
  expect(recent.headers.get('Retry-After')).toBe('45')
  expect(await recent.json()).toEqual({error: 'limit', reason: 'recent_code'})
  expect(finish.mock.calls).toEqual([
    ['1', false, 0],
    ['1', true, 0],
  ])
  expect(upstream).toHaveBeenCalledTimes(2)
})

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
  expect(rateLimit).toHaveBeenCalledWith('auth:ip:127.0.0.1', 5, undefined)
  expect(rateLimit).toHaveBeenCalledWith(expect.stringContaining('auth:email:'), 5, 600)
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
  const {send, upstream} = setup(undefined, undefined, undefined, {
    cancel: async () => {},
    claim: async () => ({kind: 'limit', retryAfterSeconds: 600}),
    finish: async () => {},
    stats: async () => ({}),
  })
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
  expect(rateLimit).toHaveBeenCalledExactlyOnceWith('auth:ip:127.0.0.1', 5, undefined)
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

test('should keep provider-verified session traffic separate from the unknown session pool', async () => {
  const admission = {forget: vi.fn(), has: vi.fn().mockResolvedValue(true), remember: vi.fn()}
  const {rateLimit, send, upstream} = setup(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    admission,
  )
  rateLimit.mockImplementation(async (key) => key !== 'auth:session:unknown:global')
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'member'},
      user: {emailVerified: true, id: 'member'},
    }),
  )
  expect((await send('/api/v1/account', undefined, true)).status).toBe(200)
  expect(rateLimit.mock.calls).toEqual([
    ['auth:session:verified:ip:127.0.0.1', 60],
    ['auth:session:verified:global', 480],
  ])
  expect(upstream).toHaveBeenCalledOnce()
})

test('should stop before generation when the shared input budget is unavailable', async () => {
  const {rateLimit, send, upstream} = setup()
  rateLimit.mockImplementation(async (key) => key !== 'chat:input:global')
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'member'},
      user: {emailVerified: true, id: 'member'},
    }),
  )

  expect((await send('/api/v1/chat', {messages}, true)).status).toBe(429)
  expect(rateLimit).toHaveBeenCalledWith(
    'chat:input:global',
    32_000_000,
    86_400,
    expect.any(Number),
  )
  expect(rateLimit.mock.calls.some(([key]) => key.startsWith('chat:provider:day:'))).toBe(false)
  expect(upstream).toHaveBeenCalledOnce()
})

test.each(['chat:input:account:member', 'chat:input:global', 'chat:provider:day:openai'])(
  'should skip memory recall when %s rejects the reply',
  async (blockedKey) => {
    const store = memoryFixtures()
    store.search.mockResolvedValue({hasDueWrites: true, hasVectors: true, matches: []})
    const {rateLimit, send, upstream} = setup(undefined, store)
    rateLimit.mockImplementation(async (key) => key !== blockedKey)
    upstream.mockResolvedValueOnce(
      Response.json({
        session: {userId: 'member'},
        user: {emailVerified: true, id: 'member'},
      }),
    )

    expect((await send('/api/v1/chat', {messages}, true)).status).toBe(429)
    expect(upstream).toHaveBeenCalledOnce()
    expect(store.search).not.toHaveBeenCalled()
    expect(store.applyPending).not.toHaveBeenCalled()
  },
)

test('should keep lexical recall when the embedding allowance is exhausted', async () => {
  const store = memoryFixtures()
  const memory = {category: 'fact', key: 'pet', text: '고양이 이름은 모모다.'} as const
  store.search.mockResolvedValue({hasDueWrites: false, hasVectors: true, matches: [memory]})
  const {rateLimit, send, upstream} = setup(undefined, store)
  rateLimit.mockImplementation(async (key) => key !== 'memory:recall:embedding:global')
  upstream
    .mockResolvedValueOnce(
      Response.json({
        session: {userId: 'member'},
        user: {emailVerified: true, id: 'member'},
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        output: [{content: [{text: '모모', type: 'output_text'}], type: 'message'}],
        status: 'completed',
      }),
    )

  expect((await send('/api/v1/chat', {messages}, true)).status).toBe(200)
  expect(rateLimit).toHaveBeenCalledWith('memory:recall:embedding:account:member', 100, 86_400)
  expect(upstream).toHaveBeenCalledTimes(2)
  expect(upstream.mock.calls[1]?.[0]).toBe('https://api.openai.com/v1/responses')
  expect(String(upstream.mock.calls[1]?.[1]?.body)).toContain(memory.text)
  expect(store.nearest).not.toHaveBeenCalled()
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

test('should accept a long archived answer while retaining the user input length limit', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_MODEL_PROVIDER = 'openrouter'
  const account = () =>
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    })
  upstream
    .mockResolvedValueOnce(account())
    .mockResolvedValueOnce(Response.json({choices: [{message: {content: '이어서 답해요.'}}]}))
    .mockResolvedValueOnce(account())
  const long = '가'.repeat(4001)
  const history = [
    {content: '이야기를 길게 들려줘.', role: 'user'},
    {content: long, role: 'assistant'},
    {content: '그다음은?', role: 'user'},
  ]

  const accepted = await send('/api/v1/chat', {messages: history}, true)
  expect(accepted.status).toBe(200)
  expect(JSON.parse(String(upstream.mock.calls[1]?.[1]?.body)).messages).toEqual([
    plainSpeech,
    ...history,
  ])
  const invalid = await send('/api/v1/chat', {messages: [{content: long, role: 'user'}]}, true)
  expect(invalid.status).toBe(400)
  expect(upstream).toHaveBeenCalledTimes(3)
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
  expect(JSON.parse(String(upstream.mock.calls[1]?.[1]?.body)).input).toEqual([
    plainSpeech,
    ...history,
  ])
})

test('should reuse the OpenRouter catalog and report the context window of the responding model', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_MODEL_PROVIDER = 'openrouter'
  env.COMPANION_OPENROUTER_MODEL = 'openrouter/auto'
  const catalogUrl = 'https://openrouter.ai/api/v1/models'
  const completionUrl = 'https://openrouter.ai/api/v1/chat/completions'
  upstream.mockImplementation(async (input) => {
    if (new URL(String(input)).pathname.endsWith('/get-session')) {
      return Response.json({
        session: {userId: 'companion-user'},
        user: {emailVerified: true, id: 'companion-user'},
      })
    }
    if (input === completionUrl) {
      return Response.json({
        choices: [{message: {content: '안녕하세요!'}}],
        model: 'test/selected-model',
        usage: {completion_tokens: 36, prompt_tokens: 230},
      })
    }
    expect(input).toBe(catalogUrl)
    return Response.json({
      data: [
        {context_length: 100_000, id: 'openrouter/auto'},
        {context_length: 32_000, id: 'test/selected-model'},
      ],
    })
  })

  const first = await send('/api/v1/chat', {messages}, true)
  const second = await send('/api/v1/chat', {messages}, true)
  expect(first.status).toBe(200)
  expect(second.status).toBe(200)
  const reply = {contextUsage: {contextWindow: 32_000, inputTokens: 230}, text: '안녕하세요!'}
  expect(await Promise.all([first.json(), second.json()])).toEqual([reply, reply])
  expect(
    upstream.mock.calls
      .map(([url]) => url)
      .filter((url) => url === completionUrl || url === catalogUrl),
  ).toEqual([completionUrl, catalogUrl, completionUrl])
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
        headers: expect.objectContaining({Authorization: 'Bearer test-openai-key'}),
      }),
    )
    expect(JSON.parse(String(upstream.mock.lastCall?.[1]?.body))).toEqual({
      input: [plainSpeech, ...messages],
      max_output_tokens: 384,
      model: expectedModel,
      ...(reasoning === undefined ? {} : {reasoning}),
      store: false,
    })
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
  expect(prompt[0]).toMatchObject(plainSpeech)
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

test.each([false, true])(
  'should bound the reply to what the archive accepts (narrated: %s)',
  async (narrated) => {
    const {send, upstream} = setup()
    const text = '긴 답변 '.repeat(2000)
    const emotions = narrated ? [{description: '좋은 소식', id: 'joy'}] : []
    const output = narrated
      ? JSON.stringify({
          segments: [0, 1, 2].map(() => ({emotion: 'joy', text: text.slice(0, 3000)})),
        })
      : text
    upstream.mockResolvedValueOnce(
      Response.json({
        session: {userId: 'member'},
        user: {emailVerified: true, id: 'member'},
      }),
    )
    upstream.mockResolvedValueOnce(
      Response.json({
        output: [{content: [{text: output, type: 'output_text'}], type: 'message'}],
        status: 'completed',
      }),
    )
    const response = await send('/api/v1/chat', {emotions, messages}, true)
    expect(response.status).toBe(200)
    const reply = await response.json()
    expect(reply.text.length).toBeLessThanOrEqual(8000)
    expect(reply.text.endsWith('…')).toBe(true)
    if (narrated) {
      expect(reply.segments.map((segment: {text: string}) => segment.text).join(' ')).toBe(
        reply.text,
      )
    }
  },
)

test('should stream a complete text and emotion pair before the model finishes', async () => {
  const {env, send, upstream} = setup()
  env.COMPANION_OPENAI_MODEL = undefined
  const events = Promise.withResolvers<ReadableStreamDefaultController<Uint8Array>>()
  const body = new ReadableStream<Uint8Array>({start: events.resolve})
  upstream.mockResolvedValueOnce(
    Response.json({
      session: {userId: 'companion-user'},
      user: {emailVerified: true, id: 'companion-user'},
    }),
  )
  upstream.mockResolvedValueOnce(
    new Response(body, {headers: {'Content-Type': 'text/event-stream'}}),
  )
  const emotions = [{description: '기쁜 상황', id: 'joy'}]
  const response = await send('/api/v1/chat', {emotions, messages, stream: true}, true)
  expect(response.headers.get('Content-Type')).toBe('application/x-ndjson')
  const reader = response.body!.getReader()
  const controller = await events.promise
  const bytes = new TextEncoder()
  const write = (event: object) =>
    controller.enqueue(bytes.encode(`data: ${JSON.stringify(event)}\r\n\r\n`))
  const delta = (value: string) => write({delta: value, type: 'response.output_text.delta'})
  const first = {emotion: 'joy', text: '잘됐어요!'}
  const second = {emotion: null, text: '내일 또 봐요.'}
  const published: string[] = []
  const decoder = new TextDecoder()
  const pending = reader.read().then(({value}) => {
    const line = decoder.decode(value)
    published.push(line)
    return JSON.parse(line)
  })
  delta('{"segments":[{"text":"잘됐어요!",')
  await Promise.resolve()
  expect(published).toEqual([])
  delta('"emotion":"joy"},')
  expect(await pending).toEqual({segment: first, type: 'segment'})

  delta(`${JSON.stringify(second)}]}`)
  expect(JSON.parse(decoder.decode((await reader.read()).value))).toEqual({
    segment: second,
    type: 'segment',
  })
  write({
    response: {
      output: [
        {
          content: [{text: JSON.stringify({segments: [first, second]}), type: 'output_text'}],
          type: 'message',
        },
      ],
      status: 'completed',
    },
    type: 'response.completed',
  })
  controller.close()
  expect(JSON.parse(decoder.decode((await reader.read()).value))).toEqual({
    reply: {segments: [first, second], text: '잘됐어요! 내일 또 봐요.'},
    type: 'complete',
  })
  expect(JSON.parse(String(upstream.mock.calls[1]?.[1]?.body)).stream).toBe(true)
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
    plainSpeech,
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
