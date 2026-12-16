import type {
  ConversationHistory,
  ConversationReply,
  ConversationSummary,
} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'

interface DeviceContext extends ConversationHistory {
  readonly emotions: readonly EmotionOption[]
}

export interface DeviceReplyRequest extends DeviceContext {
  readonly type: 'reply'
}

export interface DeviceSummaryRequest extends DeviceContext {
  readonly id: number
  readonly type: 'summarize'
}

interface DeviceSummaryCancel {
  readonly id: number
  readonly type: 'cancel-summary'
}

export type DeviceRequest = DeviceReplyRequest | DeviceSummaryRequest | DeviceSummaryCancel

export interface DeviceReplyResponse extends Partial<ConversationReply> {
  readonly notice?: string
  readonly error?: string
}

export interface DeviceSummaryResponse {
  readonly type: 'summary'
  readonly id: number
  readonly result: ConversationSummary | undefined
}

export type DeviceResponse = DeviceReplyResponse | DeviceSummaryResponse
