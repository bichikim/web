import {Channel, invoke, isTauri} from '@tauri-apps/api/core'
import {THINKING_NOTICE} from './notice'
import type {
  CharacterConversationProvider,
  ConversationHistory,
  ConversationMessage,
  ConversationReply,
  ConversationSummary,
} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
import type {CloudReply, ReplyFrame} from '../../../../poffo/src/companion/reply-stream'
import {otpVerificationNotice} from '../../../../poffo/src/companion/otp-feedback'
import {createReplyAudio} from './reply-audio'
import {voiceEndError} from '../voice/cloud-synthesis'
import type {CompanionMemoryPage, MemorySource} from '../../../../poffo/src/companion/memory'
import {
  MAXIMUM_CONTEXT_MESSAGES,
  MAXIMUM_CONTEXT_TURNS,
} from '../../../../poffo/src/companion/conversation-archive'
import {
  cloudCompactionPolicy,
  type CloudCompactionPolicy,
  DEFAULT_CLOUD_COMPACTION,
} from '../../../../poffo/src/companion/compaction-policy'
import {
  COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH,
  COMPANION_CHAT_MAXIMUM_CONTEXT_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
} from '../../../../poffo/src/companion/chat-limits'
import {
  type CloudContextUsage,
  readConversationSummary,
  RECENT_CONVERSATION_MESSAGES,
} from '../../../../poffo/src/companion/conversation-context'

interface CloudMessage extends ConversationMessage {
  readonly source?: MemorySource
}

interface CloudRequest extends ConversationHistory {
  readonly characterId?: string | undefined
  readonly emotions: readonly EmotionOption[]
  readonly messages: readonly CloudMessage[]
  readonly remember?: true | undefined
  readonly summarize?: true
  readonly voiceProfileId?: string | undefined
}

interface CloudMemory {
  available: boolean
  readonly sources: WeakMap<ConversationMessage, MemorySource>
}

interface MeasuredContext {
  readonly compaction: CloudCompactionPolicy
  readonly first: ConversationMessage | undefined
  readonly outgoing: ConversationMessage | undefined
  readonly omittedHistory: boolean
  readonly summary: string | undefined
  readonly usage: CloudContextUsage | undefined
}

const encoder = new TextEncoder()
const MESSAGES_PER_TURN = 2
const PERCENT_SCALE = 100
const jsonBytes = (value: object) => encoder.encode(JSON.stringify(value)).byteLength
const messageBytes = (message: ConversationMessage) => {
  const maximumLength =
    message.role === 'assistant'
      ? COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH
      : COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH
  return message.content.length <= maximumLength ? jsonBytes(message) : Number.POSITIVE_INFINITY
}

const turnBytes = (user: ConversationMessage, assistant: ConversationMessage) =>
  messageBytes(user) + messageBytes(assistant) + 2

const selectCloudMessages = ({messages, ...fields}: CloudRequest) => {
  const outgoing = messages.at(-1)
  if (outgoing === undefined) {
    return []
  }
  let size = jsonBytes({...fields, messages: [outgoing]})
  let start = messages.length - 1
  while (start >= 2 && messages.length - start + MESSAGES_PER_TURN <= MAXIMUM_CONTEXT_MESSAGES) {
    const user = messages[start - 2]
    const assistant = messages[start - 1]
    if (user === undefined || assistant === undefined) {
      break
    }
    size += turnBytes(user, assistant)
    if (size > COMPANION_CHAT_MAXIMUM_CONTEXT_BYTES) {
      break
    }
    start -= 2
  }
  return messages.slice(start)
}

const selectCloudPrefix = ({messages, ...fields}: CloudRequest, recent: number) => {
  let size = jsonBytes({...fields, messages: []}) - 1
  let count = 0
  const oldest = Math.min(messages.length - recent, MAXIMUM_CONTEXT_MESSAGES)
  while (count + MESSAGES_PER_TURN <= oldest) {
    const user = messages[count]
    const assistant = messages[count + 1]
    if (user === undefined || assistant === undefined) {
      break
    }
    size += turnBytes(user, assistant)
    if (size > COMPANION_CHAT_MAXIMUM_CONTEXT_BYTES) {
      break
    }
    count += MESSAGES_PER_TURN
  }
  return messages.slice(0, count)
}

interface ReplyStreamOptions {
  readonly onPartial?: ((reply: ConversationReply) => void) | undefined
  readonly narrate?: boolean
  readonly beginSettlement?: () => () => void
}

const requestReply = async (
  input: CloudRequest,
  signal: AbortSignal,
  {beginSettlement, narrate = false, onPartial}: ReplyStreamOptions = {},
) => {
  const {characterId} = input
  signal.throwIfAborted()
  const requestId = crypto.randomUUID()
  const updates = new Channel<ReplyFrame>()
  const early = Promise.withResolvers<CloudReply>()
  let textFinished = false
  let voiceFinished = false
  let audioCancelled = false
  let requestCancelled = false
  const cancel = () => {
    if (!requestCancelled) {
      requestCancelled = true
      invoke('companion_cancel', {requestId}).catch((cause: unknown) => {
        console.warn('Companion cancellation failed', cause)
      })
    }
  }
  const stopNarration = () => {
    if (audioCancelled && textFinished && !voiceFinished) {
      cancel()
    }
  }
  const audio = narrate
    ? createReplyAudio(() => {
        audioCancelled = true
        stopNarration()
      })
    : undefined
  if (onPartial !== undefined) {
    let partial: ConversationReply = {text: ''}
    updates.onmessage = (event) => {
      if (signal.aborted) {
        return
      }
      if (event.type === 'voice') {
        audio?.push(event.pcm, event.segment, event.sequence)
        return
      }
      if (event.type === 'voice-timing') {
        audio?.align(event.timing)
        return
      }
      if (event.type === 'voice-end') {
        voiceFinished = true
        if (event.reason === undefined) {
          audio?.close(event.ok, event.resumeSegment)
        } else {
          audio?.fail(voiceEndError(event.reason))
        }
        return
      }
      if (event.type === 'complete') {
        textFinished = true
        early.resolve(event.reply)
        stopNarration()
        return
      }
      if (event.type === 'error') {
        return
      }
      if (event.type === 'segment') {
        const segments = [...(partial.segments ?? []), event.segment]
        partial = {segments, text: segments.map(({text}) => text).join(' ')}
      } else {
        partial = {text: partial.text + event.text}
      }
      onPartial(audio === undefined ? partial : {...partial, audio: audio.stream})
    }
  }
  signal.addEventListener('abort', cancel, {once: true})
  const settled = narrate ? beginSettlement?.() : undefined
  const response = invoke<string | CloudReply>('companion_reply', {
    ...input,
    ...(narrate ? {narrate: true} : {}),
    requestId,
    stream: onPartial !== undefined,
    updates,
  })
    .catch((cause: unknown) => {
      audio?.close()
      throw cause
    })
    .finally(() => {
      signal.removeEventListener('abort', cancel)
      settled?.()
    })
  const result = await (narrate ? Promise.race([early.promise, response]) : response)
  signal.throwIfAborted()
  return typeof result === 'string'
    ? result
    : {
        ...result,
        ...(audio === undefined ? {} : {audio: audio.stream}),
        ...(characterId === undefined ? {} : {voiceClipId: requestId}),
      }
}

const needsCompaction = ({messages, summary}: ConversationHistory, measured?: MeasuredContext) => {
  if (
    measured === undefined ||
    measured.summary !== summary ||
    measured.first !== messages[0] ||
    measured.outgoing !== messages.at(-MESSAGES_PER_TURN)
  ) {
    return false
  }
  const {compaction, usage} = measured
  if (measured.omittedHistory || messages.length >= MAXIMUM_CONTEXT_TURNS * MESSAGES_PER_TURN) {
    return true
  }
  return compaction.method === 'turns'
    ? messages.length >= compaction.turns * MESSAGES_PER_TURN
    : usage !== undefined &&
        usage.inputTokens * PERCENT_SCALE >= usage.contextWindow * compaction.percent
}

const summarizeCloud = async (
  history: ConversationHistory,
  measured: MeasuredContext | undefined,
  memory: CloudMemory,
  signal: AbortSignal,
): Promise<ConversationSummary | undefined> => {
  const {compactionPrefix, summary} = history
  if (compactionPrefix === undefined && !needsCompaction(history, measured)) {
    return undefined
  }
  const messages = compactionPrefix ?? history.messages
  const sourceMessages = memory.available
    ? messages.map((message): CloudMessage => {
        const source = memory.sources.get(message)
        return source === undefined ? message : {...message, source}
      })
    : messages
  const fields = {
    emotions: [],
    remember: memory.available ? true : undefined,
    summarize: true,
    summary,
  } as const
  const prefix = selectCloudPrefix(
    {...fields, messages: sourceMessages},
    compactionPrefix === undefined ? RECENT_CONVERSATION_MESSAGES : 0,
  )
  if (prefix.length === 0) {
    return undefined
  }
  const remember = prefix.some(({source}) => source !== undefined) ? true : undefined
  const reply = await requestReply({...fields, messages: prefix, remember}, signal)
  const text = readConversationSummary(typeof reply === 'string' ? reply : reply.text)
  return text === undefined ? undefined : {messageCount: prefix.length, text}
}

const VERIFY_LIMIT_PREFIX = 'verify-limit:'

export const cloudError = (cause: unknown): string => {
  if (typeof cause === 'string' && cause.startsWith(VERIFY_LIMIT_PREFIX)) {
    return otpVerificationNotice(cause.slice(VERIFY_LIMIT_PREFIX.length))
  }
  switch (cause) {
    case 'login':
      return '오른쪽 위 계정 버튼에서 로그인해 주세요.'
    case 'session-expired':
      return '로그인이 만료됐어요. 다시 로그인해 주세요.'
    case 'preview-access':
      return '프리뷰 서버의 테스트 권한이 필요해요.'
    case 'code':
      return '이메일에서 받은 인증 코드를 확인해 주세요.'
    case 'invalid-request':
      return '입력 내용을 확인하고 다시 시도해 주세요.'
    case 'limit':
      return '요청이 많아요. 잠시 후에 다시 시도해 주세요.'
    case 'po-exhausted':
      return '사용할 수 있는 PO를 모두 썼어요. 계정에서 남은 PO를 확인해 주세요.'
    case 'reply-in-progress':
      return '이전 답변이 아직 처리 중이에요. 완료된 뒤 다시 보내 주세요.'
    case 'not-configured':
      return '서버가 아직 연결되지 않았어요.'
    case 'connection':
      return '인터넷 연결을 확인해 주세요.'
    case 'session-storage':
      return '로그인 정보를 저장하거나 불러오지 못했어요.'
    default:
      return '서버에 연결하지 못했어요.'
  }
}

export interface CloudAccountProfile {
  readonly archiveScope?: string
  readonly email: string | null
  readonly po?: {readonly remaining: number | null}
}

interface CodeDelivery {
  readonly status: 'sent' | 'recent_code' | 'delivery_pending' | 'queued' | 'limit'
  readonly retryAfter?: string | null
}

export const cloudAccount = {
  current: () =>
    isTauri() ? invoke<CloudAccountProfile | null>('companion_account') : Promise.resolve(null),
  deleteMemory: (id: string) => invoke<void>('companion_delete_memory', {id}),
  listMemories: (before: string | null = null) =>
    invoke<CompanionMemoryPage>('companion_list_memories', {before}),
  requestCode: (email: string) =>
    invoke<CodeDelivery | undefined>('companion_request_code', {email}),
  savedArchiveScope: () =>
    isTauri() ? invoke<string | null>('companion_saved_archive_scope') : Promise.resolve(null),
  signIn: (email: string, otp: string) =>
    invoke<CloudAccountProfile>('companion_sign_in', {email, otp}),
  signOut: () => invoke<void>('companion_sign_out'),
}

export const createCloudProvider = (
  onAccessRequired: (reason: 'login' | 'preview-access') => void,
  readEmotions: () => readonly EmotionOption[],
  shouldNarrate: () => boolean = () => false,
  voice?: {
    readonly characterId?: () => string | undefined
    readonly onSettling?: (pending: boolean) => void
    readonly profileId?: () => string | undefined
  },
): CharacterConversationProvider => {
  let measured: MeasuredContext | undefined
  let voiceRequest: AbortController | undefined
  let settling = 0
  const beginSettlement = () => {
    settling += 1
    if (settling === 1) {
      voice?.onSettling?.(true)
    }
    return () => {
      settling -= 1
      if (settling === 0) {
        voice?.onSettling?.(false)
      }
    }
  }
  const memory: CloudMemory = {available: false, sources: new WeakMap()}
  return {
    dispose() {
      voiceRequest?.abort()
      measured = undefined
      memory.available = false
    },
    id: 'cloud',
    notice: THINKING_NOTICE,
    async reply(messages, signal, onProgress, summary) {
      if (!isTauri()) {
        throw new Error('Android 앱에서 컴페니언 계정에 로그인해 주세요.')
      }
      try {
        const outgoing = messages.at(-1)
        if (outgoing !== undefined) {
          memory.sources.set(outgoing, {at: Date.now(), id: crypto.randomUUID()})
        }
        const input = {
          characterId: voice?.characterId?.(),
          emotions: readEmotions(),
          messages,
          summary,
        }
        voiceRequest?.abort()
        voiceRequest = shouldNarrate() ? new AbortController() : undefined
        const context = selectCloudMessages(input)
        const answer = await requestReply(
          {
            ...input,
            messages: context,
            ...(voiceRequest === undefined ? {} : {voiceProfileId: voice?.profileId?.()}),
          },
          voiceRequest === undefined ? signal : AbortSignal.any([signal, voiceRequest.signal]),
          {beginSettlement, narrate: voiceRequest !== undefined, onPartial: onProgress},
        )
        const metadata = typeof answer === 'string' ? undefined : answer
        memory.available = metadata?.memoryAvailable === true
        measured = {
          compaction:
            cloudCompactionPolicy.safeParse(metadata?.compaction).data ?? DEFAULT_CLOUD_COMPACTION,
          first: messages[0],
          omittedHistory: context.length < messages.length,
          outgoing,
          summary,
          usage: metadata?.contextUsage,
        }
        return answer
      } catch (cause) {
        signal.throwIfAborted()
        if (cause === 'login' || cause === 'preview-access') {
          onAccessRequired(cause)
        }
        const message =
          cause === 'service'
            ? '클라우드 답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.'
            : cloudError(cause)
        throw new Error(message)
      }
    },
    restoreSource(message, source) {
      memory.sources.set(message, source)
    },
    summarize: (history, signal) => summarizeCloud(history, measured, memory, signal),
  }
}
