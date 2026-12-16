import {Buffer} from 'node:buffer'
import {decode, encode} from '@msgpack/msgpack'
import {WebSocket} from 'undici'
import {z} from 'zod'
import type {EmotionOption, NarratedReply} from '../../companion/narrated-reply.js'
import type {ReplyFrame, ReplyUpdate, VoiceTiming} from '../../companion/reply-stream.js'
import type {fishVoice} from './voice.js'

const FISH_LIVE = 'wss://api.fish.audio/v1/tts/live/with-timestamp'
const VOICE_TIMEOUT = 60_000
const MAXIMUM_PCM_BYTES = 3_600_000
const MAXIMUM_TIMING_BYTES = 512_000
const BRIEF_TEXT_CHARACTERS = 10
const WORD_TAIL_SECONDS = 0.08
const PCM_BYTES_PER_SAMPLE = 2
const alignment = z.object({
  segments: z.array(
    z.object({end: z.number().nonnegative(), start: z.number().nonnegative(), text: z.string()}),
  ),
})
const frameSchema = z.discriminatedUnion('event', [
  z.object({
    alignment: alignment.nullish().catch(undefined),
    audio: z.instanceof(Uint8Array),
    // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio event field.
    chunk_audio_offset_sec: z.number().nonnegative().nullish().catch(undefined),
    // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio event field.
    chunk_seq: z.number().int().nonnegative(),
    content: z.string().nullish(),
    event: z.literal('audio'),
  }),
  z.object({event: z.literal('error')}),
  z.object({event: z.literal('finish'), reason: z.string()}),
])
const sentences = new Intl.Segmenter(undefined, {granularity: 'sentence'})
const comparable = (text: string) => text.replace(/\[[^\]]*\]|[^\p{L}\p{N}]/gu, '').toLowerCase()
export const isBriefVoiceLine = (text: string) => comparable(text).length < BRIEF_TEXT_CHARACTERS

export const briefVoiceByteLimit = (text: string, timing: VoiceTiming, sampleRate: number) => {
  const lastWord = timing.words.at(-1)
  if (
    lastWord === undefined ||
    comparable(timing.words.map(({text}) => text).join('')) !== comparable(text)
  ) {
    return undefined
  }
  // Fish may generate a continuation after a very short line. Keep through the last aligned word.
  return (
    Math.ceil((timing.offset + lastWord.end + WORD_TAIL_SECONDS) * sampleRate) *
    PCM_BYTES_PER_SAMPLE
  )
}

const voiceStyle = z.enum([
  'angry',
  'calm',
  'excited',
  'happy',
  'nervous',
  'sad',
  'shy',
  'warm',
  'whispering',
])
const ashVoiceStyles = new Map<string, z.infer<typeof voiceStyle>>([
  ['ash:affection', 'warm'],
  ['ash:angry', 'angry'],
  ['ash:embarrassed', 'shy'],
  ['ash:excited', 'excited'],
  ['ash:nervous', 'nervous'],
  ['ash:sad-eyes', 'sad'],
  ['ash:sad-tears', 'sad'],
])
// The visual action catalog can contain dialogue examples. Only speech style labels reach Fish.
const speechStyle = ({description, id}: EmotionOption) =>
  ashVoiceStyles.get(id) ?? voiceStyle.safeParse(description.trim().toLowerCase()).data
const cleanSpeech = (text: string) =>
  text
    .replace(
      /[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\uFE0F|\u200D/gu,
      '',
    )
    .trim()

const timingFor = (
  frame: Extract<z.infer<typeof frameSchema>, {event: 'audio'}>,
  segment: number,
  source: string | undefined,
): VoiceTiming | undefined => {
  const offset = frame.chunk_audio_offset_sec
  const words = frame.alignment?.segments
  if (offset === null || offset === undefined || words === undefined) {
    return undefined
  }
  return {
    offset,
    segment,
    sequence: frame.chunk_seq,
    ...(source === undefined ? {} : {source}),
    words,
  }
}

type VoiceConfig = NonNullable<ReturnType<typeof fishVoice>>
type VoiceSocket = Pick<
  WebSocket,
  'addEventListener' | 'binaryType' | 'close' | 'readyState' | 'send'
>

interface VoiceOutput {
  readonly connect?: (url: string, headers: VoiceConfig['headers']) => VoiceSocket
  readonly onClose?: () => void
  readonly onTextSent?: (text: string) => void
  readonly publish: (frame: ReplyFrame) => void
  readonly timedVoice?: boolean | undefined
}

const connectFishVoice: NonNullable<VoiceOutput['connect']> = (url, headers) =>
  new WebSocket(url, {headers})

const matchChunk = (
  chunks: readonly {readonly text: string}[],
  indices: ReadonlyMap<number, number>,
  sequence: number,
  spoken: string,
) => {
  const prior = indices.get(sequence)
  if (prior !== undefined) {
    return prior
  }
  if (spoken === '' || chunks[sequence]?.text.includes(spoken) === true) {
    return sequence
  }
  const from = indices.get(sequence - 1) ?? 0
  const match = chunks.findIndex(({text}, index) => index >= from && text.includes(spoken))
  return match < 0 ? sequence : match
}

const createAudioOutput = (
  chunks: readonly {readonly text: string; readonly segment: number}[],
  sampleRate: number,
  {publish, timedVoice}: VoiceOutput,
) => {
  const indices = new Map<number, number>()
  const sources = new Map<number, string>()
  const timings = new Map<number, string>()
  let timingBytes = 0
  let outputBytes = 0
  let lastOutput = -1
  let gap: number | undefined
  let briefLimit: number | undefined
  const briefAudio: {audio: Uint8Array; segment: number; sequence: number}[] = []
  const isBrief = () => chunks.length === 1 && chunks[0]!.text.length < BRIEF_TEXT_CHARACTERS
  const publishAudio = (audio: Uint8Array, segment: number, sequence: number) => {
    publish({
      pcm: Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength).toString('base64'),
      segment,
      ...(timedVoice ? {sequence} : {}),
      type: 'voice',
    })
  }
  const releaseBrief = (byteLimit = Number.POSITIVE_INFINITY) => {
    briefLimit = undefined
    let remaining = byteLimit
    for (const {audio, segment, sequence} of briefAudio.splice(0)) {
      if (remaining <= 0) {
        break
      }
      publishAudio(audio.subarray(0, remaining), segment, sequence)
      remaining -= audio.byteLength
    }
  }
  const publishTiming = (timing: VoiceTiming) => {
    const key = JSON.stringify(timing)
    if (timings.get(timing.sequence) === key) {
      return
    }
    timingBytes += Buffer.byteLength(key)
    if (timingBytes <= MAXIMUM_TIMING_BYTES) {
      timings.set(timing.sequence, key)
      publish({timing, type: 'voice-timing'})
    }
  }
  const forward = (
    frame: Extract<z.infer<typeof frameSchema>, {event: 'audio'}>,
    index: number,
    spoken: string,
  ) => {
    const sequence = frame.chunk_seq
    const segment = chunks[index]?.segment ?? chunks.at(-1)?.segment ?? 0
    if (spoken !== '') {
      sources.set(sequence, spoken)
    }
    const brief = isBrief()
    const timing =
      timedVoice || brief
        ? timingFor(frame, segment, sources.get(sequence) ?? chunks[index]?.text)
        : undefined
    if (timing !== undefined) {
      if (brief) {
        briefLimit = briefVoiceByteLimit(chunks[0]!.text, timing, sampleRate) ?? briefLimit
      }
      if (timedVoice) {
        publishTiming(timing)
      }
    }
    if (frame.audio.byteLength > 0) {
      if (chunks[index] !== undefined) {
        lastOutput = Math.max(lastOutput, index)
      }
      if (brief) {
        briefAudio.push({audio: frame.audio, segment, sequence})
      } else {
        publishAudio(frame.audio, segment, sequence)
      }
    }
  }
  return {
    complete() {
      const complete = gap === undefined && outputBytes > 0 && lastOutput === chunks.length - 1
      if (complete) {
        releaseBrief(briefLimit)
      }
      return complete
    },
    receive(frame: Extract<z.infer<typeof frameSchema>, {event: 'audio'}>) {
      outputBytes += frame.audio.byteLength
      if (outputBytes > MAXIMUM_PCM_BYTES || frame.audio.byteLength % PCM_BYTES_PER_SAMPLE !== 0) {
        return false
      }
      const sequence = frame.chunk_seq
      const spoken = comparable(frame.content ?? '')
      const index = matchChunk(chunks, indices, sequence, spoken)
      if (frame.audio.byteLength > 0 && index > lastOutput + 1) {
        gap = chunks[lastOutput + 1]?.segment
        return false
      }
      indices.set(sequence, index)
      forward(frame, index, spoken)
      return true
    },
    releaseBrief,
    resumeSegment: () => gap,
  }
}

const createPlainNarration = (push: (text: string, emotion: null, segment: number) => void) => {
  let pending = ''
  let segment = 0
  return {
    get pending() {
      return pending
    },
    update(delta: string, finish = false) {
      pending += delta
      const parts = Array.from(sentences.segment(pending))
      for (const [index, part] of parts.entries()) {
        if (
          !finish &&
          index === parts.length - 1 &&
          !/[.!?。！？][”"’')\]]*\s*$/u.test(part.segment)
        ) {
          break
        }
        push(part.segment, null, segment)
        segment += 1
        pending = pending.slice(part.segment.length)
      }
    },
  }
}

/** A single Fish session receives each committed line and emits PCM concurrently. */
export const createFishVoiceStream = (
  config: VoiceConfig,
  emotions: readonly EmotionOption[],
  request: AbortSignal,
  output: VoiceOutput,
) => {
  request.throwIfAborted()
  const signal = AbortSignal.any([request, AbortSignal.timeout(VOICE_TIMEOUT)])
  const socket = (output.connect ?? connectFishVoice)(FISH_LIVE, config.headers)
  socket.binaryType = 'arraybuffer'
  const catalog = new Map(emotions.map((emotion) => [emotion.id, speechStyle(emotion)]))
  const chunks: {readonly text: string; readonly segment: number}[] = []
  // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio request field.
  const audio = createAudioOutput(chunks, config.request.sample_rate, output)
  let stopRequested = false
  let ended = false
  let nextSegment = 0
  let resolve: (ok: boolean) => void
  const done = new Promise<boolean>((finish) => {
    resolve = finish
  })
  const waiting: (() => void)[] = []
  const close = (ok = false) => {
    if (!ended) {
      ended = true
      signal.removeEventListener('abort', abort)
      waiting.length = 0
      try {
        socket.close()
      } finally {
        resolve(ok)
        output.onClose?.()
      }
    }
  }
  const abort = () => {
    if (request.aborted && !ended) {
      console.info('companion_voice_cancelled')
    }
    close()
  }
  signal.addEventListener('abort', abort, {once: true})
  const send = (
    event: {readonly event: 'flush' | 'stop'} | {readonly event: 'text'; readonly text: string},
  ) => {
    if (ended) {
      return
    }
    const transmit = () => {
      socket.send(encode(event))
      if (event.event === 'text') {
        output.onTextSent?.(event.text)
      }
    }
    if (socket.readyState === WebSocket.OPEN) {
      transmit()
    } else {
      waiting.push(transmit)
    }
  }
  socket.addEventListener(
    'open',
    () => {
      if (!ended) {
        try {
          socket.send(encode({event: 'start', request: {...config.request, text: ''}}))
          waiting.splice(0).forEach((transmit) => transmit())
        } catch {
          close()
        }
      }
    },
    {once: true},
  )
  socket.addEventListener('close', abort, {once: true})
  socket.addEventListener('error', abort, {once: true})
  socket.addEventListener('message', ({data}) => {
    if (ended || !(data instanceof ArrayBuffer)) {
      return
    }
    try {
      const frame = frameSchema.parse(decode(data))
      if (frame.event === 'finish') {
        close(frame.reason === 'stop' && audio.complete())
        return
      }
      if (frame.event === 'error' || !audio.receive(frame)) {
        close()
      }
    } catch {
      close()
    }
  })
  const push = (text: string, emotion: string | null, segment: number) => {
    const clean = cleanSpeech(text)
    if (comparable(clean) === '') {
      return
    }
    const direction = emotion === null ? undefined : catalog.get(emotion)
    chunks.push({segment, text: comparable(clean)})
    if (chunks.length === 2) {
      audio.releaseBrief()
    }
    send({event: 'text', text: direction ? `[${direction}] ${clean} ` : `${clean} `})
    send({event: 'flush'})
  }
  const plain = createPlainNarration(push)
  const pushSegment = ({emotion, text}: NonNullable<NarratedReply['segments']>[number]) => {
    push(text, emotion, nextSegment)
    nextSegment += 1
  }
  return {
    close,
    async finish(final: NarratedReply) {
      if (!ended && !stopRequested) {
        if (final.segments !== undefined) {
          final.segments.slice(nextSegment).forEach(pushSegment)
        } else if (chunks.length === 0 && plain.pending === '') {
          plain.update(final.text, true)
        } else {
          plain.update('', true)
        }
        stopRequested = true
        if (chunks.length === 0) {
          close()
        } else {
          send({event: 'stop'})
        }
      }
      return done
    },
    resumeSegment: audio.resumeSegment,
    update(update: ReplyUpdate) {
      if (update.type === 'segment') {
        pushSegment(update.segment)
      } else {
        plain.update(update.text)
      }
    },
  }
}
