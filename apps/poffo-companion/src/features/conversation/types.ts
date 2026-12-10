import type {ConversationMessage, ConversationReply} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'

export type ConversationMode = 'cloud' | 'local'

export interface DeviceReplyRequest {
  readonly emotions: readonly EmotionOption[]
  readonly messages: readonly ConversationMessage[]
}

export interface DeviceReplyResponse extends Partial<ConversationReply> {
  readonly notice?: string
  readonly error?: string
}
