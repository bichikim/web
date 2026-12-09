import {getSupertonicModel} from '@winter-love/supertonic/model'
import {splitSpeechText} from '@winter-love/supertonic/text-chunking'
import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import type {VoiceAudio, VoiceOutput} from './synthesis'
import {readChunks} from './read-chunks'
import {
  segmentText,
  type SpeechSegmentation,
  type VoiceMessage,
} from '@winter-love/character-conversation'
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
  /** Reports the text actually playing and clears on stop; omitted disables position reporting. */
  readonly onPlayback?: (playback: VoicePlayback | null) => void
}
interface Reading extends VoiceMessage {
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
      return {end, reading, start, text}
    }
    pending.shift()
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
  return (chunk: SpeechChunk, voice: PoffoVoice) => ({
    completed() {
      chunk.reading.offset = Math.max(chunk.reading.offset, chunk.end)
      if (clearBetweenSentences && audibleChunk === chunk) {
        audibleChunk = null
        onPlayback(null)
      }
    },
    started() {
      audibleChunk = chunk
      const {offset: _offset, ...message} = chunk.reading
      onPlayback({message, offset: chunk.start})
    },
    text: chunk.text,
    voice,
  })
}

/** Pipelines selected-chat prose independently of ordered playback. */
export const createReadout = (options: ReadoutOptions) => {
  const history = new Map<string, Reading[]>()
  let current: {message: VoiceMessage; voice: PoffoVoice} | null = null
  let pending: Reading[] = []
  let active: AbortController | null = null
  const changes = new EventTarget()
  const segmentation = {
    sentenceBySentence: options.sentenceBySentence,
    shortSegmentMerge: options.shortSegmentMerge,
  }
  let disposed = false
  const playback = createPlaybackControl({
    ...options,
    onError: (cause) => {
      if (!disposed) {
        options.onError(cause)
      }
    },
  })
  const stop = () => {
    active?.abort()
    active = null
    options.port.stop?.()
    changes.dispatchEvent(new Event('change'))
    playback.reset()
    options.onPlayback?.(null)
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
          const chunk = nextChunk(pending, reserved, selection.voice, segmentation)
          return chunk === null ? null : track(chunk, selection.voice)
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
    const key = `${message.chat}:${message.id}`
    const entries = history.get(key) ?? []
    const previous = entries.at(-1)
    const reading =
      entries.find((item) => item.text === message.text) ??
      (previous && message.text.startsWith(previous.text) ? previous : {...message, offset: 0})
    reading.text = message.text
    reading.complete = message.complete
    reading.expressions = message.expressions
    reading.offset = mode === 'replay' ? 0 : reading.offset
    if (!entries.includes(reading)) {
      entries.push(reading)
    }
    history.set(key, entries)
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
    changes.dispatchEvent(new Event('change'))
    drain().catch(options.onError)
  }
  return {
    dispose: () => {
      disposed = true
      current = null
      pending = []
      stop()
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
