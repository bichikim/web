import {type Accessor, batch, createEffect, createMemo, createSignal, on, onCleanup} from 'solid-js'
import type {ConversationMessage, ConversationReply, VoiceMessage} from './types'
import {voiceContent} from './voice-content'

export const CHARACTER_SPEECH_ID = 'character-conversation'
const HISTORY_LIMIT = 12
export interface CharacterConversationProvider {
  /** Changing provider cancels the active reply and retains the dialogue. */
  readonly id: string
  readonly notice: string
  readonly reply: (
    messages: readonly ConversationMessage[],
    signal: AbortSignal,
    onStatus: (notice: string) => void,
  ) => Promise<string | ConversationReply>
  readonly dispose?: () => void
}
interface UseCharacterConversationProps {
  readonly provider: Accessor<CharacterConversationProvider>
  /** Identifies the character widget; changes clear dialogue and cancel pending work. */
  readonly widgetId: Accessor<string | undefined>
  /** Recording supersedes the previous narration without clearing visible text; omission leaves it unchanged. */
  readonly recording?: Accessor<boolean>
}

/** Owns one response bubble and bounded dialogue, separate from Codex work chats. */
export const useCharacterConversation = (props: UseCharacterConversationProps) => {
  const identity = createMemo(() => props.provider().id)
  let activeProvider: CharacterConversationProvider | null = null
  const disposeProvider = () => {
    activeProvider?.dispose?.()
    activeProvider = null
  }
  const [draft, setDraft] = createSignal('')
  const [response, setResponse] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [notice, setNotice] = createSignal('')
  const [error, setError] = createSignal<string | null>(null)
  const [message, setMessage] = createSignal<VoiceMessage | null>(null)
  let history: readonly ConversationMessage[] = []
  let controller: AbortController | null = null
  let revision = 0
  createEffect(() => {
    if (props.recording?.() === true) {
      setMessage(null)
    }
  })
  const cancel = () => {
    controller?.abort()
    controller = null
    setBusy(false)
    setNotice('')
  }
  /** Ends the current reply and narration so a fresh utterance replaces the sent draft. */
  const interrupt = () =>
    batch(() => {
      cancel()
      setDraft('')
      setMessage(null)
      setError(null)
    })
  const reset = () =>
    batch(() => {
      interrupt()
      history = []
      setResponse('')
    })
  createEffect(
    on([props.widgetId, identity], (current, previous) => {
      cancel()
      disposeProvider()
      if (current[0] !== previous?.[0]) {
        history = []
        setDraft('')
        setResponse('')
      }
      setMessage(null)
      setError(null)
    }),
  )
  onCleanup(() => {
    cancel()
    disposeProvider()
  })
  const edit = (value: string) => {
    if (!busy()) {
      setDraft(value)
    }
  }
  const send = async () => {
    const text = draft().trim()
    if (busy() || text === '' || props.widgetId() === undefined) {
      return
    }
    const request = new AbortController()
    const selected = props.provider()
    activeProvider = selected
    controller = request
    setMessage(null)
    setBusy(true)
    setError(null)
    setNotice(selected.notice)
    const messages: readonly ConversationMessage[] = [...history, {content: text, role: 'user'}]
    try {
      const result = await selected.reply(messages, request.signal, setNotice)
      if (!request.signal.aborted) {
        const answer = typeof result === 'string' ? {text: result} : result
        revision += 1
        history = [
          ...messages,
          {content: answer.text, role: 'assistant'} satisfies ConversationMessage,
        ].slice(-HISTORY_LIMIT)
        setResponse(answer.text)
        setDraft('')
        setMessage({
          chat: CHARACTER_SPEECH_ID,
          id: `${props.widgetId()}:${revision}`,
          ...voiceContent(answer),
        })
      }
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(cause instanceof Error ? cause.message : '캐릭터 응답을 만들지 못했어요.')
      }
    } finally {
      if (controller === request) {
        controller = null
        setBusy(false)
        setNotice('')
      }
    }
  }
  return {busy, cancel, draft, edit, error, interrupt, message, notice, reset, response, send}
}
