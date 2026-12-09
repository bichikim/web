export interface ConversationMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
}

export interface ReplySegment {
  readonly text: string
  readonly emotion: string | null
}

export interface ConversationReply {
  readonly text: string
  readonly segments?: readonly ReplySegment[]
}

export interface SpeechExpression {
  readonly start: number
  readonly end: number
  readonly emotion: string | null
}

export interface VoiceMessage {
  readonly id: string
  readonly chat: string
  readonly text: string
  readonly expressions?: readonly SpeechExpression[] | undefined
  /** False marks streaming prose; omitted means a completed response. */
  readonly complete?: boolean
}
