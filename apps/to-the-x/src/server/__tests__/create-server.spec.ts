/** @vitest-environment node */
import {
  storyChoices,
  storyEndings,
} from '../../experiments/event-composition/__tests__/story-fixtures'
import {
  EFFECT_CONTEXT,
  EFFECT_PLANS,
} from '../../experiments/event-composition/__tests__/effect-fixtures'
import {once} from 'node:events'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {createServer} from '../create-server'
import {generateStory} from '../event-brief/generate-story'
import {STORY_PATH, type StoryResult} from '../../experiments/event-composition/story-contract'
import {STORY_MODELS_PATH} from '../../experiments/event-composition/model-contract'
import {randomSetup} from '../../experiments/event-composition/brief/random-setup'
vi.mock('../event-brief/generate-story', () => ({generateStory: vi.fn()}))
const provider = {kind: 'ollama', model: 'test', url: 'http://127.0.0.1:11434/api/chat'} as const
const success: StoryResult = {
  model: 'test',
  ok: true,
  story: {
    choices: storyChoices('조사한다.', '무시한다.'),
    context: EFFECT_CONTEXT,
    outcomes: storyEndings([
      {
        effects: EFFECT_PLANS[0].effects,
        kind: 'success',
        story: '기록을 확보했다.',
        title: '성공 결과',
      },
    ]),
    story: '남겨진 기계가 반복 작동한다.',
    title: '남겨진 명령',
  },
}
let server: ReturnType<typeof createServer>
let url = ''
const post = (body: string, signal?: AbortSignal) =>
  fetch(`${url}${STORY_PATH}`, {
    body,
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
    signal,
  })
beforeEach(async () => {
  server = createServer({
    entries: [provider, {apiKey: 'secret', kind: 'openai', model: 'allowed'}],
    selection: {model: 'test', provider: 'ollama'},
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new TypeError('Expected TCP listener')
  }
  url = `http://127.0.0.1:${address.port}`
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => {
    server.close(() => resolve())
  })
  vi.clearAllMocks()
})
describe('createServer', () => {
  it('should expose only public model metadata and dispatch the exact allowed selection', async () => {
    const catalog = await fetch(`${url}${STORY_MODELS_PATH}`)
    const data = await catalog.json()
    expect(JSON.stringify(data)).not.toContain('secret')
    expect(data.providers).toContainEqual({id: 'openai', models: ['allowed'], name: 'OpenAI'})
    vi.mocked(generateStory).mockResolvedValue(success)
    const response = await post(
      JSON.stringify({draft: randomSetup(731), selection: {model: 'allowed', provider: 'openai'}}),
    )
    expect(response.status).toBe(200)
    expect(generateStory).toHaveBeenCalledWith(
      randomSetup(731),
      {apiKey: 'secret', kind: 'openai', model: 'allowed'},
      expect.any(AbortSignal),
      {onDiagnostic: expect.any(Function), player: undefined},
    )
  })
  it('should log output diagnostics without adding them or credentials to the HTTP response', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(generateStory).mockImplementationOnce(async (_input, _provider, _signal, options) => {
      options?.onDiagnostic?.({
        details: ['incomplete', 'max_output_tokens'],
        phase: 'effects',
        reason: 'provider-output',
      })
      return {code: 'output', ok: false}
    })
    const response = await post(
      JSON.stringify({draft: randomSetup(731), selection: {model: 'allowed', provider: 'openai'}}),
    )
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({code: 'output', ok: false})
    expect(warning).toHaveBeenCalledWith('to-the-x.event-story', {
      details: ['incomplete', 'max_output_tokens'],
      model: 'allowed',
      phase: 'effects',
      provider: 'openai',
      reason: 'provider-output',
      requestId: expect.any(String),
    })
    expect(JSON.stringify(warning.mock.calls)).not.toContain('secret')
    warning.mockRestore()
  })
  it('should reject an unregistered provider model before any generation', async () => {
    const response = await post(
      JSON.stringify({
        draft: randomSetup(731),
        selection: {model: 'unregistered', provider: 'openai'},
      }),
    )
    expect(response.status).toBe(400)
    expect(generateStory).not.toHaveBeenCalled()
  })
  it('should expose a no-store story endpoint without returning provider credentials', async () => {
    vi.mocked(generateStory).mockResolvedValue(success)
    const response = await post(
      JSON.stringify({draft: randomSetup(731), selection: {model: 'test', provider: 'ollama'}}),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual(success)
  })
  it('should reject malformed or oversized JSON without calling generation', async () => {
    const malformed = await post('{')
    expect(malformed.status).toBe(400)
    const oversized = await post(JSON.stringify({extra: 'x'.repeat(70000)}))
    expect(oversized.status).toBe(400)
    expect(await oversized.json()).toEqual({code: 'input', ok: false})
    expect(generateStory).not.toHaveBeenCalled()
  })
  it('should reject foreign origins before calling generation', async () => {
    const response = await fetch(`${url}${STORY_PATH}`, {
      body: JSON.stringify(randomSetup(731)),
      headers: {'Content-Type': 'application/json', Origin: 'https://other.example'},
      method: 'POST',
    })
    expect(response.status).toBe(403)
    expect(generateStory).not.toHaveBeenCalled()
  })
  it('should reject overlapping work and release the slot after completion', async () => {
    const started = Promise.withResolvers<void>()
    const pending = Promise.withResolvers<StoryResult>()
    vi.mocked(generateStory).mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    const first = post(
      JSON.stringify({draft: randomSetup(731), selection: {model: 'test', provider: 'ollama'}}),
    )
    await started.promise
    expect(
      (
        await post(
          JSON.stringify({draft: randomSetup(732), selection: {model: 'test', provider: 'ollama'}}),
        )
      ).status,
    ).toBe(409)
    pending.resolve(success)
    expect((await first).status).toBe(200)
    vi.mocked(generateStory).mockResolvedValue(success)
    expect(
      (
        await post(
          JSON.stringify({draft: randomSetup(732), selection: {model: 'test', provider: 'ollama'}}),
        )
      ).status,
    ).toBe(200)
  })
  it('should abort provider work when the client disconnects', async () => {
    const started = Promise.withResolvers<void>()
    const aborted = Promise.withResolvers<void>()
    vi.mocked(generateStory).mockImplementation(
      (_input, _provider, signal) =>
        new Promise((resolve) => {
          signal.addEventListener(
            'abort',
            () => {
              aborted.resolve()
              resolve({code: 'cancelled', ok: false})
            },
            {once: true},
          )
          started.resolve()
        }),
    )
    const controller = new AbortController()
    const response = post(
      JSON.stringify({draft: randomSetup(731), selection: {model: 'test', provider: 'ollama'}}),
      controller.signal,
    ).catch(() => null)
    await started.promise
    controller.abort()
    await aborted.promise
    expect(await response).toBeNull()
  })
})
