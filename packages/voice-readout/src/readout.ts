import {getSupertonicModel} from '@winter-love/supertonic/model'
import {stripSpeechEmoji} from '@winter-love/supertonic/prepare-text'
import {splitSpeechText} from '@winter-love/supertonic/text-chunking'
import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import type {VoiceAudio, VoiceOutput} from './synthesis'
import {readChunks} from './read-chunks'
import {
  type ReplyAudioChunk,
  segmentText,
  type SpeechSegmentation,
  type VoiceMessage,
} from '@winter-love/character-conversation'
import {
  createStreamReplay,
  type OpenStoredAudio,
  STREAM_REPLAY_LIMIT_BYTES,
  type StreamClip,
} from './stream-replay'
import type {VoicePlayback} from './types'

export type VoiceStatus = 'idle' | 'download' | 'generating' | 'playing' | 'buffering' | 'paused'
export interface VoiceReadoutPort {
  readonly stop?: () => void
  readonly prepare: (
    text: string,
    voice: PoffoVoice,
    signal: AbortSignal,
    observer: VoiceOutput,
  ) => Promise<VoiceAudio>
  /** Schedules audio; onStart fires on the playback clock and never delays playback. */
  readonly play: (
    audio: VoiceAudio,
    voice: PoffoVoice,
    signal: AbortSignal,
    onStart?: () => void,
  ) => Promise<void>
  readonly dispose: () => void
  readonly setPaused: (paused: boolean) => Promise<void>
}
interface ReadoutOptions extends SpeechSegmentation {
  readonly port: VoiceReadoutPort
  readonly onStatus: (status: VoiceStatus) => void
  readonly onError: (cause: unknown) => void
  readonly openStoredAudio?: OpenStoredAudio | undefined
  /** Reports the text actually playing and clears on stop; omitted disables position reporting. */
  readonly onPlayback?: (playback: VoicePlayback | null) => void
}
interface Reading extends VoiceMessage {
  audio?: VoiceMessage['audio']
  voiceClipId?: string | undefined
  text: string
  complete?: boolean
  expressions?: VoiceMessage['expressions']
  offset: number
}
interface SpeechChunk {
  readonly reading: Reading
  readonly text: string
  readonly end: number
  readonly start: number
  readonly streamed?: boolean
}
const nextChunk = (
  pending: Reading[],
  reserved: Map<Reading, number>,
  voice: PoffoVoice,
  segmentation: SpeechSegmentation,
): SpeechChunk | null => {
  const policy = getSupertonicModel(voice.model).speechPolicy
  const merge = segmentation.shortSegmentMerge
  const maximum = Math.min(
    merge?.maximumCharacters ?? 0,
    policy.recommendedLength,
    policy.maximumLength,
  )
  const shortSegmentMerge = merge === undefined ? undefined : {...merge, maximumCharacters: maximum}
  while (pending.length > 0) {
    const [reading] = pending
    const offset = reserved.get(reading) ?? reading.offset
    const segment = segmentText({...reading, ...segmentation, shortSegmentMerge}).find(
      (item) => item.end > offset,
    )
    if (segment?.complete === false) {
      return null
    }
    const rest = reading.text.slice(offset, segment?.end)
    const source = rest.trim()
    const normalized = maximum > 0 ? source.replace(/\s+/gu, ' ') : source
    const fits = maximum > 0 && Array.from(normalized).length <= maximum
    const text = fits ? normalized : splitSpeechText(rest, policy)[0]
    if (text) {
      const original = fits ? source : text
      const start = offset + Math.max(0, rest.indexOf(original))
      const end = start + original.length
      reserved.set(reading, end)
      const spoken = stripSpeechEmoji(text).trim()
      if (spoken === text || /[\p{L}\p{N}]/u.test(spoken)) {
        return {end, reading, start, text: spoken}
      }
    } else {
      pending.shift()
    }
  }
  return null
}

const createPlaybackControl = (options: ReadoutOptions) => {
  let paused = false
  let phase: VoiceStatus = 'idle'
  let control = 0
  const publish = (status: VoiceStatus) => {
    phase = status
    options.onStatus(paused ? 'paused' : status)
  }
  const resetPause = () => {
    control += 1
    const revision = control
    if (paused) {
      paused = false
      options.port.setPaused(false).catch((cause: unknown) => {
        if (control === revision) {
          options.onError(cause)
        }
      })
    }
  }
  return {
    reset: () => {
      resetPause()
      publish('idle')
    },
    status: publish,
    toggle: async () => {
      const previous = paused
      control += 1
      const revision = control
      paused = !previous
      publish(phase)
      try {
        await options.port.setPaused(paused)
      } catch (cause) {
        if (control === revision) {
          paused = previous
          publish(phase)
          throw cause
        }
      }
    },
  }
}

const trackChunkPlayback = (
  onPlayback: (playback: VoicePlayback | null) => void,
  clearBetweenSentences: boolean,
) => {
  let audibleChunk: SpeechChunk | null = null
  return (chunk: SpeechChunk, voice: PoffoVoice) => {
    let offset = chunk.start
    let spokenOffset: number | null | undefined
    const publish = () => {
      const {offset: _offset, ...message} = chunk.reading
      onPlayback({message, offset, ...(spokenOffset === undefined ? {} : {spokenOffset})})
    }
    return {
      completed() {
        chunk.reading.offset = Math.max(chunk.reading.offset, chunk.end)
        if (clearBetweenSentences && audibleChunk === chunk) {
          audibleChunk = null
          onPlayback(null)
        }
      },
      positioned(position: number | null) {
        if (audibleChunk === chunk && spokenOffset !== position) {
          spokenOffset = position
          publish()
        }
      },
      started(start = chunk.start) {
        audibleChunk = chunk
        offset = start
        spokenOffset = chunk.streamed ? null : undefined
        publish()
      },
      text: chunk.text,
      voice,
    }
  }
}

interface StreamOutcome {
  complete: boolean
  resume: number
  readonly store?: ((clip: StreamClip) => void) | undefined
}

const sentences = new Intl.Segmenter(undefined, {granularity: 'sentence'})
const resumeOffset = (reading: Reading, segment: number) =>
  reading.expressions?.[segment]?.start ??
  Array.from(sentences.segment(reading.text))[segment]?.index

const finishStream = (
  outcome: StreamOutcome,
  reading: Reading,
  {complete, resumeSegment}: {readonly complete: boolean; readonly resumeSegment?: number},
) => {
  outcome.complete = complete
  if (resumeSegment !== undefined) {
    outcome.resume = resumeOffset(reading, resumeSegment) ?? outcome.resume
  }
}

const streamSpeech =
  (
    audio: NonNullable<VoiceMessage['audio']>,
    reading: Reading,
    reserved: Map<Reading, number>,
    outcome: StreamOutcome,
  ) =>
  async (
    signal: AbortSignal,
    receive: (
      fragment: VoiceAudio,
      offset: number,
      positionAt: (seconds: number) => number | null,
    ) => void,
  ) => {
    const reader = audio.getReader()
    const cancel = () => {
      reader.cancel().catch(() => undefined)
    }
    signal.addEventListener('abort', cancel, {once: true})
    let nextSegment = 0
    let frames: ReplyAudioChunk[] | undefined = outcome.store === undefined ? undefined : []
    let bytes = 0
    try {
      // oxlint-disable no-await-in-loop -- Play each PCM frame as it becomes available.
      while (!signal.aborted) {
        const result = await reader.read()
        if (result.done || signal.aborted) {
          break
        }
        if ('complete' in result.value) {
          finishStream(outcome, reading, result.value)
          break
        }
        if (frames !== undefined) {
          bytes += result.value.samples.byteLength
          if (bytes <= STREAM_REPLAY_LIMIT_BYTES) {
            frames.push(result.value)
          } else {
            frames = undefined
          }
        }
        const {positionAt, segment, sampleRate, samples} = result.value
        const offset = reading.expressions?.[segment]?.start ?? 0
        if (segment === nextSegment) {
          outcome.resume = Math.max(outcome.resume, resumeOffset(reading, segment) ?? 0)
        }
        nextSegment = segment + 1
        receive({sampleRate, samples}, offset, (seconds) => positionAt?.(seconds, reading) ?? null)
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      reader.releaseLock()
      if (!outcome.complete || nextSegment === 0) {
        reserved.set(reading, outcome.resume)
      }
      if (!signal.aborted && outcome.complete && frames !== undefined && frames.length > 0) {
        outcome.store?.({bytes, frames})
      }
    }
  }

const nextStreamedChunk = (
  [reading]: Reading[],
  reserved: Map<Reading, number>,
  replay: ReturnType<typeof createStreamReplay>,
  track: (chunk: SpeechChunk) => ReturnType<ReturnType<typeof trackChunkPlayback>>,
) => {
  if (reading === undefined) {
    return null
  }
  const source = replay.open(reading, reading.offset === 0 && !reserved.has(reading))
  if (source === undefined) {
    return null
  }
  reserved.set(reading, Number.POSITIVE_INFINITY)
  const outcome: StreamOutcome = {
    complete: false,
    resume: 0,
    store: source.live ? (clip) => replay.store(reading, clip) : undefined,
  }
  const playback = track({end: 0, reading, start: 0, streamed: true, text: ''})
  return {
    ...playback,
    completed() {
      reading.offset = Math.max(
        reading.offset,
        outcome.complete ? reading.text.length : outcome.resume,
      )
      playback.completed()
    },
    stream: streamSpeech(source.audio, reading, reserved, outcome),
  }
}

const playNextText = (
  pending: Reading[],
  reserved: Map<Reading, number>,
  options: {readonly voice: PoffoVoice; readonly segmentation: SpeechSegmentation},
  play: (chunk: SpeechChunk) => ReturnType<ReturnType<typeof trackChunkPlayback>>,
) => {
  const chunk = nextChunk(pending, reserved, options.voice, options.segmentation)
  return chunk === null ? null : play(chunk)
}

const rememberReading = (
  history: Map<string, Reading[]>,
  message: VoiceMessage,
  replay: boolean,
) => {
  const key = `${message.chat}:${message.id}`
  const entries = history.get(key) ?? []
  const previous = entries.at(-1)
  const reading =
    entries.find(
      (item) =>
        item.text === message.text || (message.audio !== undefined && item.audio === message.audio),
    ) ?? (previous && message.text.startsWith(previous.text) ? previous : {...message, offset: 0})
  reading.text = message.text
  reading.complete = message.complete
  reading.expressions = message.expressions
  reading.voiceClipId = message.voiceClipId
  reading.audio = replay ? undefined : message.audio
  if (replay) {
    reading.offset = 0
  }
  if (!entries.includes(reading)) {
    entries.push(reading)
  }
  history.set(key, entries)
  return reading
}

/** Pipelines selected-chat prose independently of ordered playback. */
export const createReadout = (options: ReadoutOptions) => {
  const history = new Map<string, Reading[]>()
  let current: {message: VoiceMessage; voice: PoffoVoice} | null = null
  let pending: Reading[] = []
  let active: AbortController | null = null
  const replay = createStreamReplay(options.openStoredAudio)
  const changes = new EventTarget()
  const {maximumSegmentCharacters, sentenceBySentence, shortSegmentMerge} = options
  const segmentation = {maximumSegmentCharacters, sentenceBySentence, shortSegmentMerge}
  let disposed = false
  const playback = createPlaybackControl({
    ...options,
    onError: (cause) => (disposed ? undefined : options.onError(cause)),
  })
  const stop = () => {
    active?.abort()
    active = null
    options.port.stop?.()
    changes.dispatchEvent(new Event('change'))
    playback.reset()
    options.onPlayback?.(null)
  }
  const discardCompletedHistory = () => {
    const selected = current?.message
    const currentKey = selected === undefined ? undefined : `${selected.chat}:${selected.id}`
    const waiting = new Set(pending)
    for (const [key, readings] of history) {
      if (key !== currentKey && !readings.some((reading) => waiting.has(reading))) {
        history.delete(key)
      }
    }
  }
  const drain = async () => {
    if (active !== null || current === null || disposed) {
      return
    }
    const controller = new AbortController()
    active = controller
    const reserved = new Map<Reading, number>()
    const track = trackChunkPlayback((value) => {
      if (active === controller) {
        options.onPlayback?.(value)
      }
    }, options.sentenceBySentence ?? false)
    try {
      await readChunks({
        changes,
        controller,
        next: () => {
          const selection = current
          if (selection === null) {
            return null
          }
          const play = (chunk: SpeechChunk) => track(chunk, selection.voice)
          return (
            nextStreamedChunk(pending, reserved, replay, play) ??
            playNextText(pending, reserved, {segmentation, voice: selection.voice}, play)
          )
        },
        onError: options.onError,
        onStatus: (status) => {
          if (active === controller) {
            playback.status(status)
          }
        },
        port: options.port,
      })
    } finally {
      if (active === controller) {
        active = null
        discardCompletedHistory()
        playback.reset()
        options.onPlayback?.(null)
      }
    }
  }
  const update = (message: VoiceMessage | null, voice: PoffoVoice, mode?: 'replay') => {
    if (disposed) {
      return
    }
    if (message === null || !voice.enabled) {
      current = null
      pending = []
      stop()
      return
    }
    const reading = rememberReading(history, message, mode === 'replay')
    const changed =
      mode === 'replay' ||
      current?.message.chat !== message.chat ||
      JSON.stringify(current?.voice) !== JSON.stringify(voice)
    current = {message, voice}
    if (changed) {
      stop()
      pending = [reading]
    } else if (!pending.includes(reading) && reading.offset < reading.text.length) {
      pending.push(reading)
    }
    discardCompletedHistory()
    changes.dispatchEvent(new Event('change'))
    drain().catch(options.onError)
  }
  return {
    clearReplay: () => {
      discardCompletedHistory()
      replay.clear()
    },
    dispose: () => {
      disposed = true
      current = null
      pending = []
      stop()
      history.clear()
      replay.clear()
      options.port.dispose()
    },
    retry: () => {
      if (current === null || disposed) {
        return
      }
      const {message} = current
      stop()
      pending = (history.get(`${message.chat}:${message.id}`) ?? []).filter(
        (reading) => reading.offset < reading.text.length,
      )
      drain().catch(options.onError)
    },
    toggle: async () => {
      if (current === null || disposed) {
        return
      }
      if (active === null) {
        const {message} = current
        const reading = history
          .get(`${message.chat}:${message.id}`)
          ?.find((item) => item.text === message.text)
        if (reading !== undefined) {
          reading.offset = 0
          pending = [reading]
          drain().catch(options.onError)
        }
        return
      }
      await playback.toggle()
    },
    update,
  }
}
