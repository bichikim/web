import {Buffer} from 'node:buffer'
import {z} from 'zod'
import {emotionOptionsSchema} from '../../companion/narrated-reply.js'
import {
  type CloudReply,
  type NarrationFrame,
  REPLY_STREAM_MEDIA_TYPE,
} from '../../companion/reply-stream.js'
import {voiceProfileId} from '../../companion/voice-catalog.js'
import {requireAccount} from './auth.js'
import {briefVoiceByteLimit, isBriefVoiceLine} from './fish-voice-stream.js'
import {HTTP, json, readJson} from './http.js'
import {openFishNarration, voiceWorkDeadline} from './live-voice.js'
import {VoiceArchiveFullError} from './postgres-voice-archive.js'
import {streamReplyResponse} from './reply-response.js'
import {resolveFishSpeaker} from './voice.js'
import type {CompanionOptions} from './types.js'

// Fits a full valid emotion catalog from older clients, including JSON escaping.
const MAXIMUM_INPUT_BYTES = 128_000
const MAXIMUM_REQUESTS = 45
const ARCHIVED_SAMPLE_RATE = 24_000
const inputSchema = z.object({
  clipId: z.uuid(),
  emotions: emotionOptionsSchema.optional(),
  voiceProfileId: voiceProfileId.nullish(),
})

const trimBriefAudio = (answer: CloudReply, frames: string) => {
  if ((answer.segments?.length ?? 1) !== 1 || !isBriefVoiceLine(answer.text)) {
    return frames
  }
  const messages: NarrationFrame[] = frames
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const timing = messages.findLast(
    (message) => message.type === 'voice-timing' && message.timing.sequence === 0,
  )
  if (timing?.type !== 'voice-timing') {
    return frames
  }
  const byteLimit = briefVoiceByteLimit(answer.text, timing.timing, ARCHIVED_SAMPLE_RATE)
  if (byteLimit === undefined) {
    return frames
  }
  let remaining = byteLimit
  const output = messages.flatMap<NarrationFrame>((message) => {
    if (message.type !== 'voice') {
      return [message]
    }
    const pcm = Buffer.from(message.pcm, 'base64').subarray(0, remaining)
    remaining -= pcm.byteLength
    return pcm.byteLength === 0 ? [] : [{...message, pcm: pcm.toString('base64')}]
  })
  return output.map((frame) => `${JSON.stringify(frame)}\n`).join('')
}

const savedAudio = (answer: CloudReply, frames: string) => {
  const complete = JSON.stringify({reply: answer, type: 'complete'})
  return new Response(
    `${complete}\n${trimBriefAudio(answer, frames)}{"type":"voice-end","ok":true}\n`,
    {
      headers: {'Cache-Control': 'no-store, no-transform', 'Content-Type': REPLY_STREAM_MEDIA_TYPE},
    },
  )
}
const missingClip = () => json({error: 'voice_clip_missing'}, HTTP.NOT_FOUND)

export const replayVoice = async (request: Request, options: CompanionOptions) => {
  const deadline = voiceWorkDeadline()
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {data} = inputSchema.safeParse(await readJson(request, MAXIMUM_INPUT_BYTES))
  if (data === undefined) {
    return json({error: 'input'}, HTTP.BAD_REQUEST)
  }
  if (!(await options.rateLimit(`voice:replay:account:${account.id}`, MAXIMUM_REQUESTS))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const {voiceArchive} = options
  if (voiceArchive === undefined) {
    return json({error: 'not_found'}, HTTP.NOT_FOUND)
  }
  const speaker = await resolveFishSpeaker(options, data.voiceProfileId, request.signal)
  const clip = await voiceArchive.read(account.id, data.clipId, request.signal, speaker?.key)
  if (clip === undefined) {
    return missingClip()
  }
  if (clip.frames !== undefined) {
    return savedAudio(clip.answer, clip.frames)
  }
  if (speaker?.voice === undefined) {
    return json({error: 'not_found'}, HTTP.NOT_FOUND)
  }
  const archiveLease = await voiceArchive
    .claim({...clip.key, speakerKey: speaker.key}, request.signal)
    .catch((cause: unknown) => {
      if (cause instanceof VoiceArchiveFullError) {
        return null
      }
      throw cause
    })
  if (archiveLease === null) {
    return json({error: 'voice_archive_full'}, HTTP.CONFLICT)
  }
  if (archiveLease === undefined) {
    const updated = await voiceArchive.read(account.id, data.clipId, request.signal, speaker.key)
    if (updated === undefined) {
      return missingClip()
    }
    return updated.frames === undefined
      ? json({error: 'voice_pending'}, HTTP.CONFLICT)
      : savedAudio(updated.answer, updated.frames)
  }
  let streaming = false
  try {
    const live = openFishNarration(
      {
        archiveLease,
        deadline,
        emotions: data.emotions ?? [],
        speaker,
        timedVoice: true,
        userId: account.id,
      },
      options,
    )
    if (live === undefined) {
      return json({error: 'not_found'}, HTTP.NOT_FOUND)
    }
    if (!(await options.rateLimit(`voice:account:${account.id}`, MAXIMUM_REQUESTS))) {
      return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
    }
    const response = streamReplyResponse(
      request.signal,
      async () => Response.json(clip.answer),
      live,
    )
    streaming = true
    return response
  } finally {
    if (!streaming) {
      await voiceArchive.release(archiveLease).catch(() => {
        console.warn('companion_conversation_audio_release_failed')
      })
    }
  }
}
