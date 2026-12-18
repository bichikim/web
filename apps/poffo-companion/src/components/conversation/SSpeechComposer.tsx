import {type ComponentProps, createMemo, createSignal, type JSX, onCleanup, Show} from 'solid-js'
import {type TranscribeAudio, useVoiceConversation} from '@winter-love/speech-input'
import {SMicrophoneButton} from './SMicrophoneButton'
import {SSpeechSendButton} from './SSpeechSendButton'
import {SConversationTools} from './SConversationTools'
const COMPOSITION_KEY_CODE = 229
const MAXIMUM_LENGTH = 4000
const handleKeyDown: JSX.EventHandler<HTMLFormElement, KeyboardEvent> = (event) => {
  if (
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.defaultPrevented
  ) {
    event.preventDefault()
    if (!event.repeat) {
      event.currentTarget.requestSubmit()
    }
  }
}

interface SSpeechComposerProps {
  readonly value?: string
  readonly label?: string
  readonly inputLabel?: string
  readonly placeholder?: string
  readonly sendDisabled?: boolean
  readonly resetDisabled?: boolean
  readonly resetting: boolean
  readonly active?: boolean
  readonly error?: string | null
  readonly onEdit?: (value: string) => void
  readonly onSend?: () => void | Promise<void>
  readonly onReset: () => void | Promise<void>
  readonly actions: ComponentProps<typeof SConversationTools>['actions']
  readonly actionsLoading?: boolean | undefined
  readonly onToggleAction: ComponentProps<typeof SConversationTools>['onToggleAction']
  readonly onLoginRequired?: (() => void) | undefined
  readonly onRecording?: (active: boolean) => void
  readonly transcribe: TranscribeAudio
  readonly voiceBusy?: boolean
  /** Ends reply generation and narration on microphone takeover; omission leaves external work unchanged. */
  readonly onInterrupt?: () => void
}
const activityVisible = () =>
  document.visibilityState === 'visible' &&
  document.documentElement.dataset.androidActivityVisible !== 'false'

interface SMessageFieldProps extends Pick<
  SSpeechComposerProps,
  'inputLabel' | 'onLoginRequired' | 'placeholder'
> {
  readonly value: string
  readonly setInput: (input: HTMLTextAreaElement) => void
  readonly onInput: JSX.EventHandler<HTMLTextAreaElement, InputEvent>
}

const SMessageField = (props: SMessageFieldProps) => (
  <textarea
    ref={props.setInput}
    aria-label={props.inputLabel ?? '캐릭터에게 보낼 메시지'}
    aria-keyshortcuts="Control+Enter Meta+Enter"
    aria-haspopup={props.onLoginRequired === undefined ? undefined : 'dialog'}
    placeholder={
      props.onLoginRequired === undefined ? (props.placeholder ?? '말 걸기') : '로그인하고 말 걸기'
    }
    readOnly={props.onLoginRequired !== undefined}
    onClick={() => props.onLoginRequired?.()}
    onKeyDown={(event) => {
      if (
        props.onLoginRequired !== undefined &&
        !event.isComposing &&
        event.keyCode !== COMPOSITION_KEY_CODE &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        event.preventDefault()
        props.onLoginRequired()
      }
    }}
    rows={1}
    maxLength={MAXIMUM_LENGTH}
    class="relative box-border min-h-8 max-h-18 min-w-0 w-full resize-none appearance-none border-0
      bg-transparent px-2 py-1.5 [field-sizing:content] text-sm leading-5 text-ui-text
      [font-family:inherit] placeholder:text-chat-placeholder focus:outline-none"
    value={props.value}
    onInput={(event) => props.onInput(event)}
  />
)

export const SSpeechComposer = (props: SSpeechComposerProps) => {
  const [draft, setDraft] = createSignal('')
  const [input, setInput] = createSignal<HTMLTextAreaElement | null>(null)
  let disposed = false
  onCleanup(() => {
    disposed = true
  })
  const value = () => props.value ?? draft()
  const edit = (text: string) => {
    setDraft(text)
    props.onEdit?.(text)
  }
  const handleText = (text: string) =>
    edit([value().trimEnd(), text].filter(Boolean).join(' ').slice(0, MAXIMUM_LENGTH))
  const sendVoice = async (text: string) => {
    handleText(text)
    await props.onSend?.()
    if (props.error) {
      throw new Error(props.error)
    }
  }
  const awaitingReply = () => props.sendDisabled === true || props.voiceBusy === true
  const [visible, setVisible] = createSignal(activityVisible())
  const syncForeground = () => setVisible(activityVisible())
  document.addEventListener('visibilitychange', syncForeground)
  globalThis.addEventListener('poffo-foreground', syncForeground)
  onCleanup(() => {
    document.removeEventListener('visibilitychange', syncForeground)
    globalThis.removeEventListener('poffo-foreground', syncForeground)
  })
  const dictation = useVoiceConversation({
    enabled: () => props.active !== false && visible() && props.onLoginRequired === undefined,
    onActive: (active) => props.onRecording?.(active),
    onInterrupt: () => props.onInterrupt?.(),
    onSend: sendVoice,
    paused: awaitingReply,
    prepareTranscription: () => (input) => props.transcribe(input),
  })
  const capturing = createMemo(() => {
    const state = dictation.state()
    return state !== 'idle' && state !== 'waiting'
  })
  const canSend = () =>
    props.onLoginRequired === undefined &&
    !props.sendDisabled &&
    !capturing() &&
    value().trim() !== ''
  const handleMicrophone = () => {
    if (props.onLoginRequired !== undefined) {
      props.onLoginRequired()
      return
    }
    input()?.blur()
    dictation.toggle()
  }
  const handleReset = () => {
    dictation.cancel()
    return props.onReset()
  }
  const handleInput: JSX.EventHandler<HTMLTextAreaElement, InputEvent> = (event) => {
    dictation.cancel()
    edit(event.currentTarget.value)
  }
  const handleKeyboard: JSX.EventHandler<HTMLFormElement, KeyboardEvent> = (event) => {
    if (event.isComposing || event.keyCode === COMPOSITION_KEY_CODE) {
      return
    }
    if (event.key === 'Escape') {
      if (event.currentTarget.querySelector(':popover-open') === null) {
        dictation.cancel()
      }
    } else {
      handleKeyDown(event)
    }
  }
  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (event.submitter === null && capturing()) {
      dictation.submit()
      return
    }
    if (!disposed && props.active !== false && canSend()) {
      await props.onSend?.()
    }
  }
  return (
    <form
      aria-label={props.label ?? '캐릭터 대화 전송'}
      aria-keyshortcuts="Control+Enter Meta+Enter"
      class="pointer-events-auto ml-auto mr-3 grid w-[88%] min-w-0 gap-1.5 pb-2"
      classList={{invisible: props.active === false}}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyboard}
    >
      <div
        role="group"
        aria-label={'메시지 입력'}
        class="companion-conversation-tools-anchor group relative grid min-w-0
          grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-1 border border-solid border-transparent
          px-1.5 py-1 [--glass-paper:var(--companion-chat-composer)]"
      >
        <span aria-hidden="true" class="companion-composer-stroke-default">
          <span data-backdrop-glass class="companion-composer-shape companion-backdrop-glass" />
        </span>
        <span aria-hidden="true" class="companion-composer-stroke-focus">
          <span class="companion-composer-shape" />
        </span>
        <SConversationTools
          actions={props.actions}
          actionsLoading={props.actionsLoading}
          onToggleAction={props.onToggleAction}
          resetDisabled={props.resetDisabled}
          resetting={props.resetting}
          onReset={handleReset}
        />
        <SMessageField
          setInput={setInput}
          inputLabel={props.inputLabel}
          placeholder={props.placeholder}
          onLoginRequired={props.onLoginRequired}
          value={value()}
          onInput={handleInput}
        />
        <div class="relative flex items-center justify-end gap-1">
          <SMicrophoneButton
            state={dictation.state()}
            continuous
            replyPending={awaitingReply()}
            level={dictation.level()}
            onClick={handleMicrophone}
          />
          <SSpeechSendButton disabled={!canSend()} />
        </div>
      </div>
      <Show when={props.error ?? dictation.error()}>
        {(error) => (
          <p
            role="alert"
            class="order-first m-0 rounded-lg bg-ui-danger-surface px-2 py-1 text-xs text-ui-danger"
          >
            {error() ?? ''}
          </p>
        )}
      </Show>
    </form>
  )
}
