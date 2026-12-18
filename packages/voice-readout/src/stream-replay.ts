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

const clipKey = ({chat, id}: VoiceMessage) => JSON.stringify([chat, id])

export const createStreamReplay = (openStored?: OpenStoredAudio) => {
  const consumed = new WeakSet<NonNullable<VoiceMessage['audio']>>()
  const clips = new Map<string, {readonly clip: StreamClip; readonly text: string}>()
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
      const key = clipKey(message)
      const storedClip = allowReplay ? clips.get(key) : undefined
      if (storedClip?.text !== message.text) {
        const stored = allowReplay ? openStored?.(message) : undefined
        return stored === undefined ? undefined : {audio: stored, live: true}
      }
      clips.delete(key)
      clips.set(key, storedClip)
      const audio = new ReadableStream<ReplyAudioFrame>({
        start(output) {
          for (const frame of storedClip.clip.frames) {
            output.enqueue(frame)
          }
          output.enqueue({complete: true})
          output.close()
        },
      })
      return {audio, live: false}
    },
    store(message: VoiceMessage, clip: StreamClip) {
      const key = clipKey(message)
      bytes -= clips.get(key)?.clip.bytes ?? 0
      clips.delete(key)
      for (const [oldest, entry] of clips) {
        if (bytes + clip.bytes <= STREAM_REPLAY_LIMIT_BYTES) {
          break
        }
        clips.delete(oldest)
        bytes -= entry.clip.bytes
      }
      clips.set(key, {clip, text: message.text})
      bytes += clip.bytes
    },
  }
}
