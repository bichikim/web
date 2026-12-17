/** @vitest-environment node */
import {afterEach, expect, test, vi} from 'vitest'
import type {EmotionOption} from '../../../companion/narrated-reply'
import {createFishVoiceStream} from '../fish-voice-stream'
import {handleCompanionRequest} from '../handle-companion-request'
import {VoiceArchiveFullError, type VoiceArchiveLease} from '../postgres-voice-archive'
import type {CompanionOptions, CompanionVoiceArchive} from '../types'

vi.mock('../fish-voice-stream', async (original) => ({
  ...(await original<typeof import('../fish-voice-stream')>()),
  createFishVoiceStream: vi.fn(),
}))

afterEach(() => {
  vi.resetAllMocks()
})

const origin = 'https://companion.example'
const auth = {NEON_AUTH_BASE_URL: 'https://companion.neonauth.example/neondb/auth'}
const clipId = '3c7038bf-8e3f-4857-b951-56f18470eb34'
const key = {
  characterId: 'ash',
  clipId,
  generation: '00000000-0000-4000-8000-000000000000',
  userId: 'owner',
}
const lease: VoiceArchiveLease = {
  key: {...key, speakerKey: 'fixture'},
  token: '01316589-beff-49a4-b871-030af5475b8e',
}
const answer = {text: '안녕하세요.'}
const frame = {pcm: 'AEA=', segment: 0, sequence: 0, type: 'voice' as const}
const login = (userId: string) =>
  Response.json({session: {userId}, user: {emailVerified: true, id: userId}})
const replay = (
  options: CompanionOptions,
  voiceProfileId?: string,
  emotions?: readonly EmotionOption[],
) =>
  handleCompanionRequest(
    new Request(`${origin}/api/v1/voice/replay`, {
      body: JSON.stringify({clipId, emotions, voiceProfileId}),
      headers: {Cookie: '__Secure-neon-auth.session_token=companion-test-session', Origin: origin},
      method: 'POST',
    }),
    options,
  )
const archive = (frames?: string) => ({
  claim: vi.fn<CompanionVoiceArchive['claim']>().mockResolvedValue(lease),
  read: vi
    .fn<CompanionVoiceArchive['read']>()
    .mockImplementation(async (userId) =>
      userId === key.userId ? {answer, frames, key} : undefined,
    ),
  release: vi.fn(async () => undefined),
  save: vi.fn<CompanionVoiceArchive['save']>(),
  scope: vi.fn<CompanionVoiceArchive['scope']>(),
})

test('replays the saved PCM for its owner without opening a new Fish request', async () => {
  const voiceArchive = archive(`${JSON.stringify(frame)}\n`)
  const upstream = vi.fn<typeof fetch>()
  const options = {
    clientAddress: '127.0.0.1',
    env: auth,
    fetch: upstream,
    rateLimit: async () => true,
    voiceArchive,
  } satisfies CompanionOptions
  upstream.mockResolvedValueOnce(login('owner')).mockResolvedValueOnce(login('other'))
  const response = await replay(options)
  expect(response.status).toBe(200)
  expect(
    (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([{reply: answer, type: 'complete'}, frame, {ok: true, type: 'voice-end'}])
  expect((await replay(options)).status).toBe(404)
  expect(upstream).toHaveBeenCalledTimes(2)
  expect(
    upstream.mock.calls.every(([url]) => String(url).startsWith(options.env.NEON_AUTH_BASE_URL)),
  ).toBe(true)
  expect(voiceArchive.save).not.toHaveBeenCalled()
})

test('allows a saved clip when the account has exhausted its synthesis requests', async () => {
  const rateLimit = vi.fn(async (bucket: string) => !bucket.startsWith('voice:account:'))
  const response = await replay({
    clientAddress: '127.0.0.1',
    env: auth,
    fetch: async () => login(key.userId),
    rateLimit,
    voiceArchive: archive(`${JSON.stringify(frame)}\n`),
  })
  expect(response.status).toBe(200)
  expect(await response.text()).toContain(frame.pcm)
  expect(rateLimit.mock.calls.every(([bucket]) => !bucket.startsWith('voice:account:'))).toBe(true)
})

test('should replay a saved clip with the full supported multilingual emotion catalog', async () => {
  const emotions = Array.from({length: 24}, (_, index) => ({
    avoid: '이 표정은 혼자 이야기할 때만 사용해요. '.repeat(12).slice(0, 200),
    description: '기쁜 감정이 자연스럽게 드러나는 표정이에요. '.repeat(10).slice(0, 160),
    examples: '정말 잘됐네요. 같이 축하해요. '.repeat(15).slice(0, 200),
    id: `emotion-${index}`,
  }))
  const response = await replay(
    {
      clientAddress: '127.0.0.1',
      env: auth,
      fetch: async () => login(key.userId),
      rateLimit: async () => true,
      voiceArchive: archive(`${JSON.stringify(frame)}\n`),
    },
    undefined,
    emotions,
  )

  expect(response.status).toBe(200)
  expect(await response.text()).toContain(frame.pcm)
  expect(createFishVoiceStream).not.toHaveBeenCalled()
})

test('corrects the tail of an already saved short greeting without regenerating it', async () => {
  const original = {...frame, pcm: Buffer.alloc(12000, 1).toString('base64')}
  const timing = {
    timing: {
      offset: 0,
      segment: 0,
      sequence: 0,
      words: [{end: 0.12, start: 0, text: answer.text}],
    },
    type: 'voice-timing',
  }
  const voiceArchive = archive(`${JSON.stringify(original)}\n${JSON.stringify(timing)}\n`)
  const response = await replay({
    clientAddress: '127.0.0.1',
    env: auth,
    fetch: async () => login(key.userId),
    rateLimit: async () => true,
    voiceArchive,
  })
  const messages = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  expect(response.status).toBe(200)
  expect(messages).toContainEqual({...frame, pcm: Buffer.alloc(9600, 1).toString('base64')})
  expect(voiceArchive.claim).not.toHaveBeenCalled()
  expect(createFishVoiceStream).not.toHaveBeenCalled()
})

test('simultaneous playback requests for an uncached answer start a single Fish session', async () => {
  const opened = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<boolean>()
  vi.mocked(createFishVoiceStream).mockImplementation((_config, _emotions, _signal, {publish}) => {
    opened.resolve()
    return {
      close: vi.fn(),
      async finish() {
        const complete = await finish.promise
        publish(frame)
        return complete
      },
      resumeSegment: () => undefined,
      update: vi.fn(),
    }
  })
  const voiceArchive = archive()
  voiceArchive.claim.mockResolvedValueOnce(lease).mockResolvedValueOnce(undefined)
  const voiceQueue = {
    acquire: vi.fn(async () => ({model: 's3-pro-free' as const, release: async () => {}})),
    read: vi.fn(),
    save: vi.fn(),
  }
  const options = {
    clientAddress: '127.0.0.1',
    env: {...auth, COMPANION_FISH_KEY: 'test', COMPANION_FISH_REFERENCE: 'AQID'},
    fetch: async () => login(key.userId),
    rateLimit: async () => true,
    voiceArchive,
    voiceQueue,
  } satisfies CompanionOptions
  const first = await replay(options)
  await opened.promise
  const second = await replay(options)
  finish.resolve(true)
  await Promise.all([first.text(), second.text()])
  expect(createFishVoiceStream).toHaveBeenCalledOnce()
  expect(second.status).toBe(409)
  expect(voiceArchive.save).toHaveBeenCalledOnce()
  expect(voiceQueue.acquire).toHaveBeenCalledOnce()
})

test('should report a full voice archive before requesting a new synthesis', async () => {
  const voiceArchive = archive()
  voiceArchive.claim.mockRejectedValueOnce(new VoiceArchiveFullError('Full'))
  const response = await replay({
    clientAddress: '127.0.0.1',
    env: {...auth, COMPANION_FISH_KEY: 'test', COMPANION_FISH_REFERENCE: 'AQID'},
    fetch: async () => login(key.userId),
    rateLimit: async () => true,
    voiceArchive,
  })
  expect(response.status).toBe(409)
  expect(await response.json()).toEqual({error: 'voice_archive_full'})
  expect(createFishVoiceStream).not.toHaveBeenCalled()
})

test('returns not found when the conversation is reset before synthesis claims the clip', async () => {
  const voiceArchive = archive()
  voiceArchive.claim.mockResolvedValueOnce(undefined)
  voiceArchive.read
    .mockResolvedValueOnce({answer, frames: undefined, key})
    .mockResolvedValueOnce(undefined)
  const response = await replay({
    clientAddress: '127.0.0.1',
    env: {...auth, COMPANION_FISH_KEY: 'test', COMPANION_FISH_REFERENCE: 'AQID'},
    fetch: async () => login(key.userId),
    rateLimit: async () => true,
    voiceArchive,
  })
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({error: 'voice_clip_missing'})
  expect(createFishVoiceStream).not.toHaveBeenCalled()
})

test('saves each voice once and reuses earlier voices after switching back', async () => {
  const maleId = 'cff0c8ef-c461-46f9-b05b-a13e3d31443c'
  const legacy = `${JSON.stringify({...frame, pcm: 'BAA='})}\n`
  const male = {...frame, pcm: 'AgA='}
  const saved = new Map<string | undefined, string>([[undefined, legacy]])
  const voiceArchive = archive()
  voiceArchive.read.mockImplementation(async (_user, _clip, _signal, speakerKey) => ({
    answer,
    frames: saved.get(speakerKey),
    key,
  }))
  voiceArchive.claim.mockImplementation(async (claimed) => ({...lease, key: claimed}))
  voiceArchive.save.mockImplementation(async (claimed, frames) => {
    saved.set(claimed.key.speakerKey, frames.map((item) => `${JSON.stringify(item)}\n`).join(''))
  })
  vi.mocked(createFishVoiceStream).mockImplementation((config, _emotions, _signal, {publish}) => ({
    close: vi.fn(),
    async finish() {
      publish(config.request.reference_id === 'dohyeon' ? male : frame)
      return true
    },
    resumeSegment: () => undefined,
    update: vi.fn(),
  }))
  const options = {
    clientAddress: '127.0.0.1',
    env: {...auth, COMPANION_FISH_KEY: 'test', COMPANION_FISH_REFERENCE: 'AQID'},
    fetch: async () => login(key.userId),
    rateLimit: async () => true,
    voiceArchive,
    voiceCatalog: {
      read: vi.fn(),
      resolve: vi.fn(async (voiceId) => (voiceId === maleId ? 'dohyeon' : undefined)),
      update: vi.fn(),
    },
    voiceQueue: {
      acquire: async () => ({model: 's3-pro-free', release: async () => {}}),
      read: vi.fn(),
      save: vi.fn(),
    },
  } satisfies CompanionOptions

  expect(await (await replay(options, maleId)).text()).toContain(male.pcm)
  expect(await (await replay(options)).text()).toContain(frame.pcm)
  expect(await (await replay(options, maleId)).text()).toContain(male.pcm)
  expect(await (await replay(options)).text()).toContain(frame.pcm)
  expect(saved.get(undefined)).toBe(legacy)
  expect(saved.size).toBe(3)
  expect(createFishVoiceStream).toHaveBeenCalledTimes(2)
})

test.each([false, true])(
  'reserves PO for new paid replay only when no saved clip exists (cached %s)',
  async (cached) => {
    const reserve = vi.fn(async () => null)
    const response = await replay({
      clientAddress: '127.0.0.1',
      env: {...auth, COMPANION_FISH_KEY: 'test', COMPANION_FISH_REFERENCE: 'AQID'},
      fetch: async () => login(key.userId),
      quotaStore: {
        list: vi.fn(),
        read: async () => ({defaultLimit: 5000, override: null, used: 5000}),
        reserve,
        saveDefault: vi.fn(),
        saveUser: vi.fn(),
      },
      rateLimit: async () => true,
      voiceArchive: archive(cached ? `${JSON.stringify(frame)}\n` : undefined),
      voiceQueue: {
        acquire: async () => ({model: 's3-pro', release: async () => {}}),
        read: vi.fn(),
        save: vi.fn(),
      },
    })
    const frames = (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(frames.at(-1)).toEqual(
      cached
        ? {ok: true, type: 'voice-end'}
        : {ok: false, reason: 'po_exhausted', type: 'voice-end'},
    )
    expect(reserve).toHaveBeenCalledTimes(cached ? 0 : 1)
    expect(createFishVoiceStream).not.toHaveBeenCalled()
  },
)
