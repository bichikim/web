import {afterEach, expect, test, vi} from 'vitest'
import type {ConversationMessage} from '@winter-love/character-conversation'
import {type DeviceModel, prepareModel} from '../device-model'
import type {DeviceRequest, DeviceResponse} from '../types'

vi.mock('../device-model', () => ({prepareModel: vi.fn()}))

afterEach(() => vi.unstubAllGlobals())

test('should cancel local compaction for a new reply and keep using the loaded model', async () => {
  const started = Promise.withResolvers<AbortSignal>()
  const firstAnswer = Promise.withResolvers<void>()
  const nextAnswer = Promise.withResolvers<void>()
  const message = vi.fn((response: DeviceResponse) => {
    if ('text' in response && response.text === '첫 답변') {
      firstAnswer.resolve()
    }
    if ('text' in response && response.text === '다음 답변') {
      nextAnswer.resolve()
    }
  })
  vi.stubGlobal('postMessage', message)
  vi.stubGlobal('onmessage', null)
  const model = {
    countTokens: vi.fn(() => 1000),
    generate: vi
      .fn<DeviceModel['generate']>()
      .mockResolvedValueOnce('첫 답변')
      .mockResolvedValueOnce('다음 답변'),
    summarize: vi.fn<DeviceModel['summarize']>((_messages, signal) => {
      started.resolve(signal)
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {once: true})
      })
    }),
  } satisfies DeviceModel
  vi.mocked(prepareModel).mockResolvedValue(model)
  await import('../local-worker')
  const send = (data: DeviceRequest) => {
    globalThis.onmessage?.call(globalThis.window, new MessageEvent('message', {data}))
  }
  const messages = Array.from(
    {length: 6},
    (_, index): ConversationMessage => ({
      content: `메시지 ${index + 1}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
    }),
  )

  send({emotions: [], messages: messages.slice(0, 1), type: 'reply'})
  await firstAnswer.promise
  send({emotions: [], id: 1, messages, type: 'summarize'})
  const signal = await started.promise
  expect(signal.aborted).toBe(false)

  const latest = [...messages, {content: '다음 질문', role: 'user'} as const]
  send({emotions: [], messages: latest, type: 'reply'})
  await nextAnswer.promise

  expect(signal.aborted).toBe(true)
  expect(prepareModel).toHaveBeenCalledTimes(1)
  expect(model.generate).toHaveBeenLastCalledWith(latest)
  expect(message).not.toHaveBeenCalledWith(expect.objectContaining({type: 'summary'}))
})
