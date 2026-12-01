export interface ConversationMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
}

export interface VoiceMessage {
  readonly id: string
  readonly chat: string
  readonly text: string
  /** False marks streaming prose; omitted means a completed response. */
  readonly complete?: boolean
}
