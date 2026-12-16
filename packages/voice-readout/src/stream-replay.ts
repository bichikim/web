import type {
  ReplyAudioChunk,
  ReplyAudioFrame,
  VoiceMessage,
} from '@winter-love/character-conversation'

export const STREAM_REPLAY_LIMIT_BYTES = 16_000_000

export interface StreamClip {
  readonly bytes: number
  readonly frames: readonly ReplyAudioChunk[]
}

export type OpenStoredAudio = (message: VoiceMessage) => ReadableStream<ReplyAudioFrame> | undefined

export const createStreamReplay = (openStored?: OpenStoredAudio) => {
  const consumed = new WeakSet<NonNullable<VoiceMessage['audio']>>()
  const clips = new Map<VoiceMessage, StreamClip>()
  let bytes = 0
  return {
    clear() {
      clips.clear()
      bytes = 0
    },
    open(message: VoiceMessage, allowReplay: boolean) {
      const live = message.audio
      if (live !== undefined && !consumed.has(live)) {
        consumed.add(live)
        return {audio: live, live: true}
      }
      const clip = allowReplay ? clips.get(message) : undefined
      if (clip === undefined) {
        const stored = allowReplay ? openStored?.(message) : undefined
        return stored === undefined ? undefined : {audio: stored, live: true}
      }
      clips.delete(message)
      clips.set(message, clip)
      const audio = new ReadableStream<ReplyAudioFrame>({
        start(output) {
          for (const frame of clip.frames) {
            output.enqueue(frame)
          }
          output.enqueue({complete: true})
          output.close()
        },
      })
      return {audio, live: false}
    },
    store(message: VoiceMessage, clip: StreamClip) {
      bytes -= clips.get(message)?.bytes ?? 0
      clips.delete(message)
      for (const [oldest, entry] of clips) {
        if (bytes + clip.bytes <= STREAM_REPLAY_LIMIT_BYTES) {
          break
        }
        clips.delete(oldest)
        bytes -= entry.bytes
      }
      clips.set(message, clip)
      bytes += clip.bytes
    },
  }
}
