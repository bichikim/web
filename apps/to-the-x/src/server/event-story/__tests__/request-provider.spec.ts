/** @vitest-environment node */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {requestProvider} from '../request-provider'
const messages = [{content: '이야기', role: 'user'}] as const
const local = {kind: 'ollama', model: 'local', url: 'http://127.0.0.1:11434/api/chat'} as const
afterEach(() => vi.unstubAllGlobals())
describe('requestProvider', () => {
  it.each([
    {effort: 'low', model: 'gpt-6-luna', phase: 'situation' as const},
    {effort: 'low', model: 'gpt-6-luna', phase: 'effects' as const},
    {effort: 'medium', model: 'gpt-6-luna', phase: 'outcomes' as const},
    {effort: 'none', model: 'configured-model', phase: 'situation' as const},
  ])(
    'should scope reasoning effort to each Luna phase: $model $phase',
    async ({effort, model, phase}) => {
      const fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            output: [{content: [{text: '{}', type: 'output_text'}], type: 'message'}],
            status: 'completed',
          }),
        ),
      )
      vi.stubGlobal('fetch', fetch)
      await requestProvider(
        {apiKey: 'test-key', kind: 'openai', model},
        messages,
        new AbortController().signal,
        phase,
      )
      expect(JSON.parse(fetch.mock.calls[0][1].body).reasoning).toEqual({effort})
    },
  )
  it('should distinguish a transport failure without exposing the exception content', async () => {
    const onDiagnostic = vi.fn()
    const fetch = vi.fn().mockRejectedValue(new TypeError('private network detail'))
    vi.stubGlobal('fetch', fetch)
    expect(
      await requestProvider(local, messages, new AbortController().signal, {
        onDiagnostic,
        phase: 'situation',
      }),
    ).toEqual({code: 'provider', ok: false})
    expect(onDiagnostic).toHaveBeenCalledWith({phase: 'situation', reason: 'provider-transport'})
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain('private network detail')
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('should diagnose an incomplete effects response without accepting its JSON prefix', async () => {
    const onDiagnostic = vi.fn()
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          incomplete_details: {reason: 'max_output_tokens'},
          output: [
            {content: [{text: '{"outcomes":{}} repeated', type: 'output_text'}], type: 'message'},
          ],
          status: 'incomplete',
        }),
      ),
    )
    vi.stubGlobal('fetch', fetch)
    expect(
      await requestProvider(
        {apiKey: 'private-key', kind: 'openai', model: 'gpt-6-luna'},
        messages,
        new AbortController().signal,
        {onDiagnostic, phase: 'effects'},
      ),
    ).toEqual({code: 'output', ok: false})
    expect(onDiagnostic).toHaveBeenCalledWith({
      details: ['incomplete', 'max_output_tokens'],
      phase: 'effects',
      reason: 'provider-output',
    })
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain('private-key')
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain('repeated')
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('should call OpenAI directly without OpenRouter routing fields and accept structured text', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          output: [{content: [{text: '{}', type: 'output_text'}], type: 'message'}],
          status: 'completed',
        }),
      ),
    )
    vi.stubGlobal('fetch', fetch)
    expect(
      await requestProvider(
        {apiKey: 'direct-key', kind: 'openai', model: 'gpt-6-luna'},
        messages,
        new AbortController().signal,
      ),
    ).toEqual({ok: true, text: '{}'})
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(init.headers.Authorization).toBe('Bearer direct-key')
    const body = JSON.parse(init.body)
    expect(body).not.toHaveProperty('provider')
    expect(body).toMatchObject({
      max_output_tokens: 4096,
      model: 'gpt-6-luna',
      reasoning: {effort: 'low'},
      store: false,
      stream: false,
    })
    expect(body.text.format).toMatchObject({strict: true, type: 'json_schema'})
  })
  it('should request structured local output once and reject token-truncated output', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({done: true, done_reason: 'length', message: {content: '{}'}})),
      )
    vi.stubGlobal('fetch', fetch)
    expect(await requestProvider(local, messages, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body).toMatchObject({model: 'local', stream: false, think: false})
    expect(body.format.required).toContain('choices')
  })
  it('should keep cloud credentials in the adapter and normalize completed Responses text', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          output: [{content: [{text: '{}', type: 'output_text'}], type: 'message'}],
          status: 'completed',
        }),
      ),
    )
    vi.stubGlobal('fetch', fetch)
    expect(
      await requestProvider(
        {apiKey: 'private-key', kind: 'openrouter', model: 'configured-model'},
        messages,
        new AbortController().signal,
      ),
    ).toEqual({ok: true, text: '{}'})
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://openrouter.ai/api/v1/responses')
    expect(init.headers.Authorization).toBe('Bearer private-key')
    expect(JSON.parse(init.body)).toMatchObject({
      background: false,
      model: 'configured-model',
      store: false,
      stream: false,
    })
    expect(init.body).not.toContain('private-key')
  })
  it('should normalize a provider rejection without retrying or changing providers', async () => {
    const onDiagnostic = vi.fn()
    const fetch = vi.fn().mockResolvedValue(new Response('private diagnostic', {status: 429}))
    vi.stubGlobal('fetch', fetch)
    expect(
      await requestProvider(local, messages, new AbortController().signal, {
        onDiagnostic,
        phase: 'effects',
      }),
    ).toEqual({
      code: 'provider',
      ok: false,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(onDiagnostic).toHaveBeenCalledWith({
      details: ['status:429'],
      phase: 'effects',
      reason: 'provider-http',
    })
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain('private diagnostic')
  })
})
