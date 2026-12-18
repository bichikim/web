import {afterEach, expect, it, vi} from 'vitest'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {createVoiceClient} from '../client'
import * as alignment from '@winter-love/voice-readout/align-speech-shapes'
import type {LipSyncCue} from '@winter-love/poffo-player/lipsync/types'
import type {VoiceAudio} from '../synthesis'

const {local, chatgpt, player} = vi.hoisted(() => ({
  chatgpt: {dispose: vi.fn(), generate: vi.fn()},
  local: {dispose: vi.fn(), generate: vi.fn()},
  player: {dispose: vi.fn(), enqueue: vi.fn(), setPaused: vi.fn()},
}))
vi.mock('../resident-synthesis', () => ({createResidentSynthesis: vi.fn(() => local)}))
vi.mock('../synthesis', () => ({createSynthesis: vi.fn(() => local)}))
vi.mock('../live-synthesis', () => ({createLiveSynthesis: () => chatgpt}))
vi.mock('@winter-love/voice-readout/audio-player', () => ({createAudioPlayer: () => player}))
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})
it('should schedule generated audio while vowel alignment is still pending', async () => {
  const audio = {sampleRate: 16000, samples: new Float32Array(1600).fill(0.1), text: '아'}
  local.generate.mockResolvedValueOnce(audio)
  const alignmentResult = Promise.withResolvers<readonly LipSyncCue[]>()
  const align = vi
    .spyOn(alignment, 'alignSpeechShapes')
    .mockReturnValueOnce(alignmentResult.promise)
  const client = createVoiceClient({analyzeSpeech: () => true})
  const signal = new AbortController().signal
  const prepared = await client.prepare('원문', DEFAULT_POFFO_VOICE, signal, {status: vi.fn()})
  await client.play(prepared, DEFAULT_POFFO_VOICE, signal)
  expect(prepared.samples).toBe(audio.samples)
  const [scheduled, , , callbacks] = player.enqueue.mock.lastCall as [
    VoiceAudio,
    number,
    AbortSignal,
    {onScheduled: () => void},
  ]
  expect(scheduled.samples).toBe(audio.samples)
  expect(align).not.toHaveBeenCalled()
  callbacks.onScheduled()
  expect(align).toHaveBeenCalledWith({audio, signal, text: '아'})
  expect(scheduled.shapeCues).toBeUndefined()
  const cues: readonly LipSyncCue[] = [{end: 0.1, shape: 'a', start: 0}]
  alignmentResult.resolve(cues)
  await alignmentResult.promise
  expect(scheduled.shapeCues).toBe(cues)
  client.dispose()
})

it('should pause the shared audio player without disposing synthesis models', async () => {
  const client = createVoiceClient({retainLocalModel: true})
  await client.setPaused(true)
  await client.setPaused(false)
  expect(player.setPaused.mock.calls).toEqual([[true], [false]])
  expect(local.dispose).not.toHaveBeenCalled()
  client.dispose()
})

it('should route local and ChatGPT narration independently without replacing the local synthesis client', async () => {
  const client = createVoiceClient()
  const signal = new AbortController().signal
  const status = vi.fn()
  await client.prepare('local', DEFAULT_POFFO_VOICE, signal, {status: status})
  await client.prepare('remote', {...DEFAULT_POFFO_VOICE, provider: 'chatgpt'}, signal, {
    status: status,
  })
  await client.prepare('local again', DEFAULT_POFFO_VOICE, signal, {status: status})
  expect(local.generate.mock.calls.map(([text]) => text)).toEqual(['local', 'local again'])
  expect(chatgpt.generate).toHaveBeenCalledExactlyOnceWith(
    'remote',
    {...DEFAULT_POFFO_VOICE, provider: 'chatgpt'},
    signal,
    {status},
  )
  client.dispose()
  expect(local.dispose).toHaveBeenCalledOnce()
  expect(chatgpt.dispose).toHaveBeenCalledOnce()
})
it('should route ChatGPT settings speech separately and apply its playback speed', async () => {
  const client = createVoiceClient()
  const signal = new AbortController().signal
  const status = vi.fn()
  const voice = {...DEFAULT_POFFO_VOICE, provider: 'chatgpt' as const, speed: 1.25}
  const audio = {sampleRate: 48000, samples: Float32Array.of(0.1)}
  await client.prepare('ChatGPT 설정 음성', voice, signal, {status: status})
  expect(chatgpt.generate).toHaveBeenCalledExactlyOnceWith('ChatGPT 설정 음성', voice, signal, {
    status,
  })
  expect(local.generate).not.toHaveBeenCalled()
  await client.play(audio, voice, signal)
  expect(player.enqueue).toHaveBeenCalledWith(audio, 80, signal, {onStart: undefined, speed: 1.25})
  client.dispose()
  expect(chatgpt.dispose).toHaveBeenCalledOnce()
})
it('should apply ChatGPT playback speed and preserve the existing locally synthesized speed', async () => {
  const client = createVoiceClient()
  const audio = {sampleRate: 24_000, samples: Float32Array.of(0.1)}
  const signal = new AbortController().signal
  await client.play(audio, {...DEFAULT_POFFO_VOICE, provider: 'chatgpt', speed: 1.5}, signal)
  expect(player.enqueue).toHaveBeenLastCalledWith(audio, 80, signal, {
    onStart: undefined,
    speed: 1.5,
  })
  await client.play(audio, {...DEFAULT_POFFO_VOICE, speed: 1.5}, signal)
  expect(player.enqueue).toHaveBeenLastCalledWith(audio, 80, signal, {onStart: undefined, speed: 1})
  client.dispose()
})

it('should retain local models only for narration and keep previews on their own disposable worker', async () => {
  const {createSynthesis} = await import('../synthesis')
  const {createResidentSynthesis} = await import('../resident-synthesis')
  const preview = createVoiceClient()
  expect(createSynthesis).toHaveBeenCalledOnce()
  expect(createResidentSynthesis).not.toHaveBeenCalled()
  preview.dispose()
  const narration = createVoiceClient({retainLocalModel: true})
  expect(createResidentSynthesis).toHaveBeenCalledOnce()
  expect(createSynthesis).toHaveBeenCalledOnce()
  narration.dispose()
})

it('should preserve audio streaming while acoustic lip sync is enabled', async () => {
  const audio = {sampleRate: 16000, samples: new Float32Array(640)}
  const pending = Promise.withResolvers<typeof audio>()
  chatgpt.generate.mockImplementationOnce((_text, _voice, _signal, observer) => {
    observer.audio?.(audio)
    return pending.promise
  })
  const client = createVoiceClient({analyzeSpeech: () => true})
  const status = vi.fn()
  const stream = vi.fn()
  const preparing = client.prepare(
    '아이우에오',
    {...DEFAULT_POFFO_VOICE, provider: 'chatgpt'},
    new AbortController().signal,
    {audio: stream, status},
  )
  expect(stream).toHaveBeenCalledExactlyOnceWith(audio)
  expect(chatgpt.generate.mock.lastCall?.[3]).toEqual({audio: stream, status})
  pending.resolve(audio)
  expect(await preparing).toBe(audio)
  client.dispose()
})

it('should play local stream fragments immediately and share their sentence alignment', async () => {
  const fragment = {sampleRate: 16000, samples: new Float32Array(1600)}
  const sentence = {...fragment, samples: new Float32Array(3200), text: '아오'}
  const pending = Promise.withResolvers<typeof sentence>()
  const alignmentResult = Promise.withResolvers<readonly LipSyncCue[]>()
  const align = vi
    .spyOn(alignment, 'alignSpeechShapes')
    .mockReturnValueOnce(alignmentResult.promise)
  local.generate.mockImplementationOnce((_text, _voice, _signal, observer) => {
    observer.audio(fragment)
    observer.audio(fragment)
    return pending.promise
  })
  const client = createVoiceClient({analyzeSpeech: () => true})
  const signal = new AbortController().signal
  const receive = vi.fn((clip: VoiceAudio) => client.play(clip, DEFAULT_POFFO_VOICE, signal))
  const preparing = client.prepare(sentence.text, DEFAULT_POFFO_VOICE, signal, {
    audio: receive,
    status: vi.fn(),
  })
  expect(player.enqueue).toHaveBeenCalledTimes(2)
  expect(align).not.toHaveBeenCalled()
  const [first, second] = receive.mock.calls.map(([clip]) => clip.shapeSegment)
  expect(first?.offset).toBe(0)
  expect(second?.offset).toBeCloseTo(0.1)
  expect(first?.track).toBe(second?.track)
  expect(first?.track.shapeCues).toBeUndefined()
  pending.resolve(sentence)
  expect(await preparing).toBe(sentence)
  expect(align).toHaveBeenCalledExactlyOnceWith({audio: sentence, signal, text: sentence.text})
  const cues: readonly LipSyncCue[] = [{end: 0.1, shape: 'a', start: 0}]
  alignmentResult.resolve(cues)
  await alignmentResult.promise
  expect(second?.track.shapeCues).toBe(cues)
  client.dispose()
})
