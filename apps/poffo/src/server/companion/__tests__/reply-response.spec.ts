/** @vitest-environment node */
import {expect, test, vi} from 'vitest'
import {VoiceArchiveFullError} from '../postgres-voice-archive.js'
import {type OpenLiveVoice, streamReplyResponse} from '../reply-response.js'

const line = (text: string) => ({text, type: 'text' as const})

test('delivers text and the final answer while waiting for a voice slot', async () => {
  const opened = Promise.withResolvers<Awaited<ReturnType<OpenLiveVoice>>>()
  const open = vi.fn<OpenLiveVoice>().mockReturnValue(opened.promise)
  const update = vi.fn()
  const finish = vi.fn(async () => true)
  const close = vi.fn()
  const response = streamReplyResponse(
    new AbortController().signal,
    async (_signal, publish) => {
      expect(open).not.toHaveBeenCalled()
      publish(line('안녕하세요.'))
      publish(line(' 반가워요.'))
      return Response.json({text: '안녕하세요. 반가워요.'})
    },
    open,
  )
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const read = async () => JSON.parse((await reader.read()).value ?? 'null')
  expect(await read()).toEqual(line('안녕하세요.'))
  expect(await read()).toEqual(line(' 반가워요.'))
  expect(await read()).toEqual({reply: {text: '안녕하세요. 반가워요.'}, type: 'complete'})
  expect(open).toHaveBeenCalledOnce()
  expect(update).not.toHaveBeenCalled()

  opened.resolve({close, finish, resumeSegment: () => undefined, update})
  expect(await read()).toEqual({ok: true, type: 'voice-end'})
  expect(update.mock.calls).toEqual([[line('안녕하세요.')], [line(' 반가워요.')]])
  expect(finish).toHaveBeenCalledExactlyOnceWith({text: '안녕하세요. 반가워요.'})
  expect(await reader.read()).toMatchObject({done: true})
  expect(close).toHaveBeenCalledOnce()
})

test('cancels the voice ticket when a client disconnects while the slot is queued', async () => {
  const requested = Promise.withResolvers<AbortSignal>()
  const opened = Promise.withResolvers<Awaited<ReturnType<OpenLiveVoice>>>()
  const close = vi.fn()
  const update = vi.fn()
  const response = streamReplyResponse(
    new AbortController().signal,
    async (_signal, publish) => {
      publish(line('안녕하세요.'))
      return Response.json({text: '안녕하세요.'})
    },
    (signal) => {
      requested.resolve(signal)
      return opened.promise
    },
  )
  const signal = await requested.promise
  await response.body?.cancel()
  expect(signal.aborted).toBe(true)
  opened.resolve({close, finish: vi.fn(), resumeSegment: () => undefined, update})
  await opened.promise
  expect(update).not.toHaveBeenCalled()
  expect(close).toHaveBeenCalled()
})

test('should deliver the text reply even when the voice archive is full', async () => {
  const reply = {text: '안녕하세요.'}
  const response = streamReplyResponse(
    new AbortController().signal,
    async (_signal, publish) => {
      publish(line(reply.text))
      return Response.json(reply)
    },
    async () => {
      throw new VoiceArchiveFullError('Full')
    },
  )
  const frames = (await response.text())
    .trim()
    .split('\n')
    .map((message) => JSON.parse(message))
  expect(frames).toEqual([
    line(reply.text),
    {reply, type: 'complete'},
    {ok: false, reason: 'voice_archive_full', type: 'voice-end'},
  ])
})
