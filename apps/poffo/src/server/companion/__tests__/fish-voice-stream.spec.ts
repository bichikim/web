import {decode, encode} from '@msgpack/msgpack'
import {expect, it, vi} from 'vitest'
import {createFishVoiceStream} from '../fish-voice-stream.js'
import {fishVoice} from '../voice.js'

class Socket extends EventTarget {
  binaryType: 'arraybuffer' | 'blob' = 'blob'
  readyState = 0
  readonly send = vi.fn<(bytes: Uint8Array) => void>()
  readonly close = vi.fn()

  open() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }
}

const transport = () => {
  const socket = new Socket()
  return {connect: vi.fn(() => socket), socket}
}

it('does not create a socket for a cancelled request', () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const {connect} = transport()
  const reason = new DOMException('Cancelled', 'AbortError')
  expect(() =>
    createFishVoiceStream(config, [], AbortSignal.abort(reason), {connect, publish: vi.fn()}),
  ).toThrow(reason)
  expect(connect).not.toHaveBeenCalled()
})

it('releases an interrupted connection once and drops its queued text', async () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const {connect, socket} = transport()
  const onClose = vi.fn()
  const onTextSent = vi.fn()
  const stream = createFishVoiceStream(config, [], new AbortController().signal, {
    connect,
    onClose,
    onTextSent,
    publish: vi.fn(),
  })
  const done = stream.finish({text: '연결이 끊기기 전에 대기하던 문장입니다.'})
  socket.dispatchEvent(new Event('close'))
  socket.open()
  stream.close()

  await expect(done).resolves.toBe(false)
  expect(onClose).toHaveBeenCalledOnce()
  expect(socket.close).toHaveBeenCalledOnce()
  expect(onTextSent).not.toHaveBeenCalled()
  expect(socket.send).not.toHaveBeenCalled()
})

it('should stop at a missing PCM segment and announce where recovery starts', async () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const publish = vi.fn()
  const {connect, socket} = transport()
  const stream = createFishVoiceStream(config, [], new AbortController().signal, {connect, publish})
  socket.open()
  const segments = ['첫째 문장입니다.', '둘째 문장입니다.', '셋째 문장입니다.'].map((text) => ({
    emotion: null,
    text,
  }))
  segments.forEach((segment) => stream.update({segment, type: 'segment'}))
  const emit = (sequence: number) =>
    socket.dispatchEvent(
      new MessageEvent('message', {
        // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio event field.
        data: encode({
          audio: Uint8Array.of(0, 64),
          chunk_seq: sequence,
          content: segments[sequence]!.text,
          event: 'audio',
        }).slice().buffer,
      }),
    )
  const done = stream.finish({segments, text: segments.map(({text}) => text).join(' ')})
  emit(0)
  emit(2)
  socket.dispatchEvent(
    new MessageEvent('message', {data: encode({event: 'finish', reason: 'stop'}).slice().buffer}),
  )
  await expect(done).resolves.toBe(false)
  expect(stream.resumeSegment()).toBe(1)
  expect(publish).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({segment: 0}))
})
it('reports only voice text actually sent to the connected socket', () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const onTextSent = vi.fn()
  const start = () => {
    const {connect, socket} = transport()
    const stream = createFishVoiceStream(config, [], new AbortController().signal, {
      connect,
      onTextSent,
      publish: vi.fn(),
    })
    return {socket, stream}
  }
  const segment = {segment: {emotion: null, text: '안녕!'}, type: 'segment'} as const
  const {stream: cancelled, socket: cancelledSocket} = start()
  cancelled.update(segment)
  cancelled.close()
  cancelledSocket.open()
  expect(cancelledSocket.send).not.toHaveBeenCalled()
  expect(onTextSent).not.toHaveBeenCalled()

  const {socket, stream} = start()
  stream.update(segment)
  expect(onTextSent).not.toHaveBeenCalled()
  socket.open()
  stream.close()
  expect(onTextSent).toHaveBeenCalledExactlyOnceWith('안녕! ')
})

it('should drop keycap emojis while retaining ordinary numbers in Fish Audio input', () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const {connect, socket} = transport()
  const stream = createFishVoiceStream(config, [], new AbortController().signal, {
    connect,
    publish: vi.fn(),
  })
  socket.open()
  stream.update({segment: {emotion: null, text: '1️⃣ 2번 출구예요.'}, type: 'segment'})
  stream.close()

  expect(socket.send.mock.calls.map(([bytes]) => decode(bytes))).toEqual([
    expect.objectContaining({event: 'start'}),
    {event: 'text', text: '2번 출구예요. '},
    {event: 'flush'},
  ])
})

it('should send only the greeting when a visual action is chosen from example dialogue', () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const {connect, socket} = transport()
  const stream = createFishVoiceStream(
    config,
    [{description: '안녕하세요! 만나서 반가워요.', id: 'ash:cat-paws'}],
    new AbortController().signal,
    {connect, publish: vi.fn()},
  )
  socket.open()
  stream.update({segment: {emotion: 'ash:cat-paws', text: '안녕하세요!'}, type: 'segment'})
  stream.close()

  expect(socket.send.mock.calls.map(([bytes]) => decode(bytes))).toContainEqual({
    event: 'text',
    text: '안녕하세요! ',
  })
})

it('should trim a standalone short line at its verified last word', async () => {
  const config = fishVoice({COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'})!
  const {connect, socket} = transport()
  const publish = vi.fn()
  const stream = createFishVoiceStream(config, [], new AbortController().signal, {connect, publish})
  const text = '안녕하세요!'
  const emit = (event: object) =>
    socket.dispatchEvent(new MessageEvent('message', {data: encode(event).slice().buffer}))
  socket.open()
  stream.update({segment: {emotion: null, text}, type: 'segment'})
  const done = stream.finish({text})
  // oxlint-disable eslint-js/camelcase -- Fish Audio event fields.
  emit({
    audio: new Uint8Array(12000).fill(1),
    chunk_seq: 0,
    content: text,
    event: 'audio',
  })
  emit({
    alignment: {segments: [{end: 0.12, start: 0, text}]},
    audio: new Uint8Array(),
    chunk_audio_offset_sec: 0,
    chunk_seq: 0,
    event: 'audio',
  })
  // oxlint-enable eslint-js/camelcase
  expect(publish).not.toHaveBeenCalled()
  emit({event: 'finish', reason: 'stop'})

  await expect(done).resolves.toBe(true)
  expect(publish).toHaveBeenCalledExactlyOnceWith({
    pcm: Buffer.alloc(9600, 1).toString('base64'),
    segment: 0,
    type: 'voice',
  })
})

it('should send the registered voice and each emotion and relay PCM in the same Fish session', async () => {
  const config = fishVoice(
    {COMPANION_FISH_KEY: 'tts-test', COMPANION_FISH_REFERENCE: 'AQID'},
    'registered-fish-voice',
  )
  expect(config).toBeDefined()
  const publish = vi.fn()
  const {connect, socket} = transport()
  const stream = createFishVoiceStream(
    config!,
    [{description: '기쁘고 행복해서 환하게 웃어요.', id: 'ash:excited'}],
    new AbortController().signal,
    {connect, publish, timedVoice: true},
  )
  expect(connect).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^wss:/u),
    expect.objectContaining({model: 's3-pro-free'}),
  )
  socket.open()
  const start = decode(socket.send.mock.calls[0]![0])
  expect(start).toMatchObject({event: 'start', request: {reference_id: 'registered-fish-voice'}})
  expect(start).not.toHaveProperty('request.references')

  const first = {emotion: 'ash:excited', text: '안녕하세요! 오늘 함께하게 되어 기뻐요.'}
  const next = {emotion: null, text: '만나서 반가워요.'}
  stream.update({segment: first, type: 'segment'})
  const emit = (event: object) => {
    socket.dispatchEvent(new MessageEvent('message', {data: encode(event).slice().buffer}))
  }
  // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio event field.
  emit({audio: Uint8Array.of(0, 64), chunk_seq: 0, content: first.text, event: 'audio'})
  expect(publish).toHaveBeenCalledExactlyOnceWith({
    pcm: 'AEA=',
    segment: 0,
    sequence: 0,
    type: 'voice',
  })
  // oxlint-disable eslint-js/camelcase -- Fish Audio event fields.
  emit({
    alignment: {segments: [{end: 0.5, start: 0, text: first.text}]},
    audio: new Uint8Array(),
    chunk_audio_offset_sec: 0,
    chunk_seq: 0,
    event: 'audio',
  })
  // oxlint-enable eslint-js/camelcase
  expect(publish).toHaveBeenLastCalledWith({
    timing: {
      offset: 0,
      segment: 0,
      sequence: 0,
      source: '안녕하세요오늘함께하게되어기뻐요',
      words: [{end: 0.5, start: 0, text: first.text}],
    },
    type: 'voice-timing',
  })
  stream.update({segment: next, type: 'segment'})
  const done = stream.finish({segments: [first, next], text: `${first.text} ${next.text}`})
  // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio event field.
  emit({audio: Uint8Array.of(0, 65), chunk_seq: 1, content: next.text, event: 'audio'})
  emit({event: 'finish', reason: 'stop'})
  await expect(done).resolves.toBe(true)
  expect(socket.send.mock.calls.map(([bytes]) => decode(bytes))).toEqual([
    {
      event: 'start',
      request: {
        ...config?.request,
        text: '',
      },
    },
    {event: 'text', text: '[excited] 안녕하세요! 오늘 함께하게 되어 기뻐요. '},
    {event: 'flush'},
    {event: 'text', text: '만나서 반가워요. '},
    {event: 'flush'},
    {event: 'stop'},
  ])
})
