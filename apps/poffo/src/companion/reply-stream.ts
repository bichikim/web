import type {z} from 'zod'
import type {cloudCompactionPolicy} from './compaction-policy.js'
import type {CloudContextUsage} from './conversation-context.js'
import type {NarratedReply} from './narrated-reply.js'

export const REPLY_STREAM_MEDIA_TYPE = 'application/x-ndjson'

export interface CloudReply extends NarratedReply {
  readonly voiceClipId?: string
  readonly compaction?: z.infer<typeof cloudCompactionPolicy>
  readonly contextUsage?: CloudContextUsage
  readonly memoryAvailable?: boolean
}

export type ReplyUpdate =
  | {readonly type: 'text'; readonly text: string}
  | {readonly type: 'segment'; readonly segment: NonNullable<NarratedReply['segments']>[number]}

export interface VoiceTiming {
  readonly sequence: number
  readonly segment: number
  readonly offset: number
  readonly source?: string
  readonly words: readonly {readonly text: string; readonly start: number; readonly end: number}[]
}

export type ReplyFrame =
  | ReplyUpdate
  | {readonly type: 'complete'; readonly reply: CloudReply}
  | {
      readonly type: 'voice'
      readonly pcm: string
      readonly segment: number
      readonly sequence?: number
    }
  | {readonly type: 'voice-timing'; readonly timing: VoiceTiming}
  | {
      readonly type: 'voice-end'
      readonly ok: boolean
      readonly reason?: 'pending' | 'po_exhausted' | 'reply_in_progress' | 'voice_archive_full'
      readonly resumeSegment?: number
    }
  | {readonly type: 'error'; readonly error: 'limit' | 'unavailable'}

export type NarrationFrame = Extract<ReplyFrame, {type: 'voice' | 'voice-timing'}>
