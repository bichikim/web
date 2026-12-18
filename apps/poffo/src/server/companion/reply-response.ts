import {
  type CloudReply,
  REPLY_STREAM_MEDIA_TYPE,
  type ReplyFrame,
  type ReplyUpdate,
} from '../../companion/reply-stream.js'
import {HTTP} from './http.js'
import {VoiceUsageBlocked} from './account-usage.js'
import {VoiceArchiveFullError} from './postgres-voice-archive.js'

interface LiveVoice {
  readonly close: () => void
  readonly finish: (reply: CloudReply) => Promise<boolean>
  readonly resumeSegment: () => number | undefined
  readonly update: (update: ReplyUpdate) => void
}

export type OpenLiveVoice = (
  signal: AbortSignal,
  publish: (frame: ReplyFrame) => void,
) => Promise<LiveVoice | undefined>

export class VoicePendingError extends Error {}

const queueNarration = (
  open: OpenLiveVoice,
  request: AbortSignal,
  publish: (frame: ReplyFrame) => void,
) => {
  const stop = new AbortController()
  const signal = AbortSignal.any([request, stop.signal])
  const pending: ReplyUpdate[] = []
  let voice: LiveVoice | undefined
  let settled = false
  let reason: Extract<ReplyFrame, {type: 'voice-end'}>['reason']
  let opening: Promise<void> | undefined
  const start = () => {
    opening ??= open(signal, publish)
      .then((opened) => {
        voice = opened
        if (signal.aborted) {
          opened?.close()
        } else {
          pending.forEach((text) => opened?.update(text))
        }
      })
      .catch((cause: unknown) => {
        voice?.close()
        voice = undefined
        reason =
          cause instanceof VoicePendingError
            ? 'pending'
            : cause instanceof VoiceUsageBlocked
              ? cause.reason
              : cause instanceof VoiceArchiveFullError
                ? 'voice_archive_full'
                : undefined
        if (!signal.aborted && reason === undefined) {
          console.warn(
            'companion_live_voice_open_failed',
            cause instanceof Error ? cause.name : 'unknown',
          )
        }
      })
      .finally(() => {
        pending.length = 0
        settled = true
      })
    return opening
  }
  return {
    close() {
      stop.abort()
      voice?.close()
    },
    async finish(final: CloudReply) {
      await start()
      const ok = await voice?.finish(final).catch(() => false)
      const resumeSegment = voice?.resumeSegment()
      return {
        ok: ok === true,
        ...(reason === undefined ? {} : {reason}),
        ...(resumeSegment === undefined ? {} : {resumeSegment}),
        type: 'voice-end' as const,
      }
    },
    update(update: ReplyUpdate) {
      if (voice !== undefined) {
        try {
          voice.update(update)
        } catch {
          voice.close()
          voice = undefined
        }
      } else if (!settled) {
        pending.push(update)
        start()
      }
    },
  }
}

export const streamReplyResponse = (
  request: AbortSignal,
  reply: (signal: AbortSignal, publish: (update: ReplyUpdate) => void) => Promise<Response>,
  openVoice?: OpenLiveVoice,
  finishUsage?: () => Promise<void> | undefined,
) => {
  const stop = new AbortController()
  const signal = AbortSignal.any([request, stop.signal])
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    cancel: () => stop.abort(),
    async start(controller) {
      const send = (frame: ReplyFrame) => {
        if (!signal.aborted) {
          controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`))
        }
      }
      const voice = openVoice === undefined ? undefined : queueNarration(openVoice, signal, send)
      let voiceEnd: Extract<ReplyFrame, {type: 'voice-end'}> | undefined
      try {
        const response = await reply(signal, (update) => {
          send(update)
          voice?.update(update)
        })
        if (response.ok) {
          const final: CloudReply = await response.json()
          send({reply: final, type: 'complete'})
          voiceEnd = await voice?.finish(final)
        } else {
          send({
            error: response.status === HTTP.TOO_MANY_REQUESTS ? 'limit' : 'unavailable',
            type: 'error',
          })
        }
      } catch {
        send({error: 'unavailable', type: 'error'})
      } finally {
        voice?.close()
        await finishUsage?.()
        if (voiceEnd !== undefined) {
          send(voiceEnd)
        }
        if (!stop.signal.aborted) {
          controller.close()
        }
      }
    },
  })
  return new Response(body, {
    headers: {'Cache-Control': 'no-store, no-transform', 'Content-Type': REPLY_STREAM_MEDIA_TYPE},
  })
}
