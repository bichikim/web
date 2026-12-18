import {
  type Accessor,
  batch,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  type Setter,
} from 'solid-js'
import {createConversationHistory, type SummarizeConversation} from './conversation-history'
import {compareSavedTurnIds, type PendingTurn, useConversationArchive} from './conversation-archive'
import type {
  ArchivedTurn,
  ConversationArchive,
  ConversationHistory,
  ConversationMessage,
  ConversationReply,
  ConversationSource,
  SavedConversation,
  VoiceMessage,
} from './types'
import {voiceContent} from './voice-content'

export const CHARACTER_SPEECH_ID = 'character-conversation'
export interface CharacterConversationProvider {
  /** Changing provider cancels the active reply and retains the dialogue. */
  readonly id: string
  readonly notice: string
  readonly reply: (
    messages: readonly ConversationMessage[],
    signal: AbortSignal,
    onProgress: (progress: string | ConversationReply) => void,
    summary?: string,
  ) => Promise<string | ConversationReply>
  /** Compresses an old prefix while replies keep using the latest available context. */
  readonly summarize?: SummarizeConversation
  /** Registers the stable source for an utterance loaded from durable history. */
  readonly restoreSource?: (message: ConversationMessage, source: ConversationSource) => void
  readonly dispose?: () => void
}
interface UseCharacterConversationProps {
  readonly provider: Accessor<CharacterConversationProvider>
  /** Optional archive for this account, mode, and character. Omission keeps a session in memory. */
  readonly archive?: Accessor<ConversationArchive | undefined>
  /** Clears the submitted draft immediately so the next draft can be edited during a reply. */
  readonly draftWhileBusy?: boolean
  /** Identifies the character widget; changes clear dialogue and cancel pending work. */
  readonly widgetId: Accessor<string | undefined>
  /** Recording supersedes the previous narration without clearing visible text; omission leaves it unchanged. */
  readonly recording?: Accessor<boolean>
  /** Keeps the entire current session visible while limiting the model context separately. */
  readonly retainTranscript?: boolean
  /** Narrates committed stream segments before the full reply is saved. */
  readonly streamNarration?: Accessor<boolean>
}

interface ReplyRequest {
  readonly controller: AbortController
  readonly restoreDraft: () => void
}

const useConversationDraft = (busy: Accessor<boolean>, draftWhileBusy: Accessor<boolean>) => {
  const [draft, setDraft] = createSignal('')
  let revision = 0
  const clearDraft = () => setDraft('')
  const edit = (value: string) => {
    if (!busy() || draftWhileBusy()) {
      revision += 1
      setDraft(value)
    }
  }
  const prepareDraft = (submitted: string) => {
    const submittedRevision = revision
    const allowNextDraft = draftWhileBusy()
    return {
      restore() {
        if (allowNextDraft && revision === submittedRevision) {
          setDraft(submitted)
        }
      },
      sent() {
        if (allowNextDraft) {
          clearDraft()
        }
      },
      succeeded() {
        if (!allowNextDraft) {
          clearDraft()
        }
      },
    }
  }
  return {clearDraft, draft, edit, prepareDraft}
}

const createReply = (
  result: string | ConversationReply,
  widgetId: string | undefined,
  revision: number,
) => {
  const answer = typeof result === 'string' ? {text: result} : result
  const reply = {content: answer.text, role: 'assistant'} satisfies ConversationMessage
  const voice = {
    chat: CHARACTER_SPEECH_ID,
    id: `${widgetId}:${revision}`,
    ...voiceContent(answer),
    ...(answer.voiceClipId === undefined ? {} : {voiceClipId: answer.voiceClipId}),
  }
  return {reply, voice}
}

interface TranscriptOptions {
  readonly port: Accessor<ConversationArchive | undefined>
  readonly history: ReturnType<typeof createConversationHistory>
  readonly setResponse: Setter<string>
  readonly setTranscript: Setter<readonly ConversationMessage[]>
  readonly record: (answer: ConversationReply) => ConversationMessage
  readonly restoreSource: (message: ConversationMessage, source: ConversationSource) => void
  readonly beforeDelete: () => void
  readonly afterDelete: (keepDraft: boolean) => void
}

const mergeArchivedPage = (
  older: readonly (readonly ConversationMessage[])[],
  current: readonly ConversationMessage[],
  idOf: (message: ConversationMessage) => string | undefined,
) => {
  const groups = Array.from({length: current.length / 2}, (_, index) =>
    current.slice(index * 2, index * 2 + 2),
  )
  return [...older, ...groups]
    .sort(([left], [right]) => {
      const first = left === undefined ? undefined : idOf(left)
      const second = right === undefined ? undefined : idOf(right)
      if (first === undefined || second === undefined) {
        return Number(first === undefined) - Number(second === undefined)
      }
      return compareSavedTurnIds(first, second)
    })
    .flat()
}

const useArchivedTranscript = (options: TranscriptOptions) => {
  const archive = useConversationArchive()
  const restoreTurn = (turn: ArchivedTurn) => {
    const outgoing = {content: turn.input, role: 'user'} satisfies ConversationMessage
    const reply = options.record(turn.answer)
    archive.track(outgoing, turn.id)
    options.restoreSource(outgoing, turn.source)
    return [outgoing, reply] as const
  }
  const restore = (saved: SavedConversation, pending: readonly PendingTurn[]) => {
    const restored = new Map(saved.context.map((turn) => [turn.id, restoreTurn(turn)]))
    const prefix = saved.compactionPrefix?.map((turn) => [turn.id, restoreTurn(turn)] as const)
    const byId = new Map([...restored, ...(prefix ?? [])])
    const queued = pending.flatMap(({message, turn}) => {
      options.restoreSource(message, turn.source)
      return [message, options.record(turn.answer)]
    })
    options.history.restore({
      compactionPrefix: prefix?.flatMap(([, turn]) => turn),
      messages: [...[...restored.values()].flat(), ...queued],
      summary: saved.summary ?? undefined,
    })
    options.setTranscript([
      ...saved.turns.flatMap((turn) => byId.get(turn.id) ?? restoreTurn(turn)),
      ...queued,
    ])
    options.setResponse(pending.at(-1)?.turn.answer.text ?? saved.turns.at(-1)?.answer.text ?? '')
  }
  const open = (port: ConversationArchive) => archive.open(port, restore)
  const ensure = () => {
    const port = options.port()
    return port === undefined || archive.ready(port)
      ? true
      : open(port).then((ready) => ready && options.port() === port)
  }
  return {
    ...archive,
    async deleteHistory({keepDraft = false} = {}) {
      const port = options.port()
      if (
        (archive.busy() && !archive.canResetWhileOpening()) ||
        (port !== undefined && !archive.knows(port) && !(await ensure()))
      ) {
        return false
      }
      options.beforeDelete()
      if (!(await archive.reset())) {
        return false
      }
      options.afterDelete(keepDraft)
      return true
    },
    ensure,
    older: () =>
      archive.older((turns) => {
        const older = turns.map(restoreTurn)
        options.setTranscript((current) =>
          options.port()?.outbox === undefined
            ? [...older.flat(), ...current]
            : mergeArchivedPage(older, current, archive.idOf),
        )
      }),
    open,
    retrySave: () => {
      const port = options.port()
      return port !== undefined && !archive.knows(port) && !archive.busy()
        ? open(port)
        : archive.retrySave(restore)
    },
  }
}

const retryWhenConnected = (
  archive: ReturnType<typeof useArchivedTranscript>,
  submitting: Accessor<boolean>,
) => {
  const [requested, setRequested] = createSignal(false)
  const scheduleSaveRetry = () => setRequested(true)
  const retrySave = () => (submitting() ? Promise.resolve(false) : archive.retrySave())
  createEffect(() => {
    if (requested() && !submitting() && !archive.busy()) {
      setRequested(false)
      retrySave()
    }
  })
  if (typeof document !== 'undefined') {
    const visible = () => {
      if (document.visibilityState === 'visible') {
        scheduleSaveRetry()
      }
    }
    globalThis.addEventListener('online', scheduleSaveRetry)
    document.addEventListener('visibilitychange', visible)
    onCleanup(() => {
      globalThis.removeEventListener('online', scheduleSaveRetry)
      document.removeEventListener('visibilitychange', visible)
    })
  }
  return {retrySave, scheduleSaveRetry}
}

interface ReplySubmission {
  readonly outgoing: ConversationMessage
  readonly provider: CharacterConversationProvider
  readonly result: string | ConversationReply
  readonly signal: AbortSignal
}

interface ReplyOptions extends Pick<
  UseCharacterConversationProps,
  'draftWhileBusy' | 'provider' | 'widgetId'
> {
  readonly context: () => ConversationHistory
  readonly blocked: Accessor<boolean>
  readonly ensureArchive: () => true | Promise<boolean>
  readonly onBegin: () => void
  readonly prepareReply: (submission: ReplySubmission) => Promise<() => void>
}

const useReplySubmission = (options: ReplyOptions) => {
  let activeReply: ReplyRequest | null = null
  let activeProvider: CharacterConversationProvider | null = null
  const [busy, setBusy] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const {clearDraft, draft, edit, prepareDraft} = useConversationDraft(
    busy,
    () => options.draftWhileBusy === true,
  )
  const [notice, setNotice] = createSignal('')
  const [error, setError] = createSignal<string | null>(null)
  const [pending, setPending] = createSignal<ConversationMessage | null>(null)
  const [partial, setPartial] = createSignal<ConversationReply | null>(null)
  const cancel = () => {
    const request = activeReply
    activeReply = null
    request?.controller.abort()
    if (!saving()) {
      request?.restoreDraft()
    }
    setPending(null)
    setPartial(null)
    setSaving(false)
    setBusy(false)
    setNotice('')
  }
  const dispose = () => {
    cancel()
    activeProvider?.dispose?.()
    activeProvider = null
  }
  const send = async () => {
    const submitted = draft()
    const text = submitted.trim()
    if (busy() || options.blocked() || text === '' || options.widgetId() === undefined) {
      return
    }
    const controller = new AbortController()
    const submittedDraft = prepareDraft(submitted)
    const request: ReplyRequest = {controller, restoreDraft: submittedDraft.restore}
    const selected = options.provider()
    activeProvider = selected
    activeReply = request
    const outgoing = {content: text, role: 'user'} satisfies ConversationMessage
    batch(() => {
      submittedDraft.sent()
      setBusy(true)
      setError(null)
    })
    try {
      const ready = options.ensureArchive()
      if (ready !== true) {
        setNotice('대화 기록을 불러오는 중…')
        const opened = await ready
        controller.signal.throwIfAborted()
        if (!opened) {
          request.restoreDraft()
          return
        }
      }
      const context = options.context()
      batch(() => {
        options.onBegin()
        setPending(outgoing)
        setNotice(selected.notice)
      })
      const result = await selected.reply(
        [...context.messages, outgoing],
        controller.signal,
        (progress) => {
          if (activeReply === request && !controller.signal.aborted) {
            if (typeof progress === 'string') {
              setNotice(progress)
            } else {
              setPartial(progress)
            }
          }
        },
        context.summary,
      )
      controller.signal.throwIfAborted()
      batch(() => {
        setSaving(true)
        setNotice('대화를 저장하는 중…')
      })
      const commit = await options.prepareReply({
        outgoing,
        provider: selected,
        result,
        signal: controller.signal,
      })
      controller.signal.throwIfAborted()
      batch(() => {
        setPending(null)
        setPartial(null)
        commit()
        submittedDraft.succeeded()
      })
    } catch (cause) {
      if (!controller.signal.aborted) {
        request.restoreDraft()
        setError(cause instanceof Error ? cause.message : '캐릭터 응답을 만들지 못했어요.')
      }
    } finally {
      if (activeReply === request) {
        activeReply = null
        batch(() => {
          setPending(null)
          setPartial(null)
          setSaving(false)
          setBusy(false)
          setNotice('')
        })
      }
    }
  }
  return {
    busy,
    cancel,
    clearDraft,
    clearError: () => setError(null),
    dispose,
    draft,
    edit,
    error,
    notice,
    partial,
    pending,
    saving,
    send,
  }
}

const createStreamingNarration = (
  props: Pick<UseCharacterConversationProps, 'recording' | 'streamNarration' | 'widgetId'>,
  nextRevision: () => number,
  setMessage: Setter<VoiceMessage | null>,
) => {
  let revision: number | undefined
  return {
    takeRevision() {
      const current = revision
      revision = undefined
      return current
    },
    update(partial: ConversationReply | null) {
      if (partial === null) {
        setMessage((current) => (current?.complete === false ? null : current))
        return
      }
      if (!props.streamNarration?.() || props.recording?.()) {
        return
      }
      const content = voiceContent(partial)
      if (content.text !== '') {
        revision ??= nextRevision()
        setMessage({
          ...(partial.audio === undefined ? {} : {audio: partial.audio}),
          chat: CHARACTER_SPEECH_ID,
          complete: false,
          id: `${props.widgetId()}:${revision}`,
          ...content,
        })
      }
    },
  }
}

const summarizeArchivedHistory = (
  archive: Pick<ReturnType<typeof useArchivedTranscript>, 'compact' | 'hasPending'>,
  summarize: CharacterConversationProvider['summarize'],
) =>
  summarize === undefined
    ? undefined
    : async (snapshot: ConversationHistory, signal: AbortSignal) => {
        const summary = archive.hasPending() ? undefined : await summarize(snapshot, signal)
        return summary === undefined
          ? undefined
          : archive.compact(snapshot.compactionPrefix ?? snapshot.messages, summary, signal)
      }

export const useCharacterConversation = (props: UseCharacterConversationProps) => {
  const identity = createMemo(() => props.provider().id)
  const history = createConversationHistory()
  const [response, setResponse] = createSignal('')
  const [message, setMessage] = createSignal<VoiceMessage | null>(null)
  const [transcript, setTranscript] = createSignal<readonly ConversationMessage[]>([])
  const replies = new WeakMap<ConversationMessage, VoiceMessage>()
  let revision = 0
  const nextRevision = () => (revision += 1)
  const narration = createStreamingNarration(props, nextRevision, setMessage)
  const record = (answer: ConversationReply, replyRevision = nextRevision()) => {
    const {reply, voice} = createReply(answer, props.widgetId(), replyRevision)
    replies.set(reply, voice)
    return reply
  }
  const submission = useReplySubmission({
    blocked: () => archive.busy(),
    context: history.read,
    draftWhileBusy: props.draftWhileBusy === true,
    ensureArchive: () => archive.ensure(),
    onBegin() {
      narration.takeRevision()
      setMessage(null)
    },
    async prepareReply({outgoing, provider, result, signal}) {
      const answer: ConversationReply =
        typeof result === 'string'
          ? {text: result}
          : {
              ...(result.segments === undefined ? {} : {segments: result.segments}),
              text: result.text,
              ...(result.voiceClipId === undefined ? {} : {voiceClipId: result.voiceClipId}),
            }
      const source = await archive.save(outgoing, answer, signal)
      if (source !== undefined) {
        provider.restoreSource?.(outgoing, source)
      }
      return () => {
        const audio = typeof result === 'string' ? undefined : result.audio
        const reply = record(answer, narration.takeRevision())
        const voice = replies.get(reply) ?? null
        history.addTurn(outgoing, reply, summarizeArchivedHistory(archive, provider.summarize))
        setTranscript((previous) =>
          props.retainTranscript ? [...previous, outgoing, reply] : history.read().messages,
        )
        setResponse(reply.content)
        if (props.recording?.() !== true) {
          setMessage(voice === null || audio === undefined ? voice : {...voice, audio})
        }
      }
    },
    provider: props.provider,
    widgetId: props.widgetId,
  })
  createEffect(() => narration.update(submission.partial()))
  const messages = createMemo(() => {
    const outgoing = submission.pending()
    return outgoing === null ? transcript() : [...transcript(), outgoing]
  })
  const interrupt = (keepDraft = false) =>
    batch(() => {
      submission.cancel()
      if (!keepDraft) {
        submission.clearDraft()
      }
      setMessage(null)
      submission.clearError()
    })
  const reset = (keepDraft = false) =>
    batch(() => {
      interrupt(keepDraft)
      history.reset()
      setTranscript([])
      setResponse('')
    })
  const archive = useArchivedTranscript({
    afterDelete: reset,
    beforeDelete: () => {
      submission.cancel()
      history.cancel()
    },
    history,
    port: () => props.archive?.(),
    record,
    restoreSource: (message, source) => props.provider().restoreSource?.(message, source),
    setResponse,
    setTranscript,
  })
  createEffect(() => props.recording?.() === true && setMessage(null))
  createEffect(
    on([props.widgetId, identity, () => props.archive?.()], (current, previous) => {
      submission.dispose()
      history.cancel()
      if (current[0] !== previous?.[0]) {
        submission.clearDraft()
      }
      if (current[0] !== previous?.[0] || current[2] !== previous?.[2]) {
        history.reset()
        setTranscript([])
        setResponse('')
      }
      setMessage(null)
      submission.clearError()
      archive.clear()
      const [, , currentArchive] = current
      if (currentArchive !== undefined) {
        archive.open(currentArchive)
      }
    }),
  )
  onCleanup(() => {
    submission.dispose()
    history.cancel()
  })
  return {
    ...retryWhenConnected(archive, submission.busy),
    archiveBusy: archive.busy,
    busy: submission.busy,
    cancel: () => {
      if (!submission.saving()) {
        submission.cancel()
      }
    },
    canResetWhileOpening: archive.canResetWhileOpening,
    deleteHistory: archive.deleteHistory,
    draft: submission.draft,
    edit: submission.edit,
    error: () => submission.error() ?? archive.error(),
    hasOlder: archive.hasOlder,
    interrupt: () => {
      if (!submission.saving()) {
        interrupt()
      }
    },
    message,
    messages,
    notice: submission.notice,
    older: archive.older,
    partial: submission.partial,
    reset,
    response,
    saveError: archive.saveError,
    saving: submission.saving,
    send: submission.send,
    voiceFor: (reply: ConversationMessage) => replies.get(reply),
  }
}
