export interface ConversationMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string
}

export interface ConversationHistory {
  readonly compactionPrefix?: readonly ConversationMessage[] | undefined
  readonly messages: readonly ConversationMessage[]
  readonly summary?: string | undefined
}

export interface ConversationSummary {
  readonly messageCount: number
  readonly text: string
}

export interface ReplySegment {
  readonly text: string
  readonly emotion: string | null
}

export interface ConversationReply {
  readonly text: string
  readonly voiceClipId?: string | undefined
  readonly segments?: readonly ReplySegment[]
  readonly audio?: ReadableStream<ReplyAudioFrame>
}

export interface ReplyAudioChunk {
  readonly sampleRate: number
  readonly samples: Float32Array
  readonly segment: number
  readonly positionAt?: (
    seconds: number,
    source: Pick<VoiceMessage, 'text' | 'expressions'>,
  ) => number | null
}

export type ReplyAudioFrame =
  | ReplyAudioChunk
  | {readonly complete: boolean; readonly resumeSegment?: number}

export interface ConversationSource {
  readonly at: number
  readonly id: string
}

export interface ArchivedTurn {
  readonly id: string
  readonly input: string
  readonly answer: ConversationReply
  readonly source: ConversationSource
}

export interface ConversationPage {
  readonly nextCursor: string | null
  readonly turns: readonly ArchivedTurn[]
}

export interface SavedConversation extends ConversationPage {
  readonly compactionPrefix?: readonly ArchivedTurn[] | undefined
  readonly generation: string
  readonly context: readonly ArchivedTurn[]
  readonly through: string | null
  readonly summary: string | null
}

export type PendingArchivedTurn = Omit<ArchivedTurn, 'id'>

export interface ConversationOutboxState {
  readonly generation: string
  readonly pending: readonly PendingArchivedTurn[]
  readonly resetPending: boolean
}

export interface ConversationOutbox {
  readonly read: (signal: AbortSignal) => Promise<ConversationOutboxState | null>
  readonly write: (state: ConversationOutboxState | null, signal: AbortSignal) => Promise<void>
}

export class ConversationArchiveConflictError extends Error {}

export interface ConversationArchive {
  /** Durable archives return canonical unsigned decimal IDs in save order. */
  readonly outbox?: ConversationOutbox
  readonly open: (signal: AbortSignal) => Promise<SavedConversation>
  readonly page: (
    generation: string,
    before: string,
    signal: AbortSignal,
  ) => Promise<ConversationPage>
  readonly append: (
    generation: string,
    after: string | null,
    turn: PendingArchivedTurn,
    signal: AbortSignal,
  ) => Promise<string>
  readonly compact: (
    generation: string,
    prefix: {readonly from: string | null; readonly through: string; readonly summary: string},
    signal: AbortSignal,
  ) => Promise<void>
  readonly reset: (generation: string, signal: AbortSignal) => Promise<string>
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
  readonly voiceClipId?: string | undefined
  readonly expressions?: readonly SpeechExpression[] | undefined
  readonly audio?: ConversationReply['audio']
  /** False marks streaming prose; omitted means a completed response. */
  readonly complete?: boolean
}
