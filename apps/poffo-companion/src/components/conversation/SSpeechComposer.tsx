import {createMemo, createSignal, type JSX, onCleanup, Show} from 'solid-js'
import {type TranscribeAudio, useVoiceConversation} from '@winter-love/speech-input'
import {SMicrophoneButton} from './SMicrophoneButton'
import {SSpeechSendButton} from './SSpeechSendButton'
const COMPOSITION_KEY_CODE = 229
const MAXIMUM_LENGTH = 4000

const handleKeyDown: JSX.EventHandler<HTMLFormElement, KeyboardEvent> = (event) => {
  if (
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.defaultPrevented &&
    !event.isComposing &&
    event.keyCode !== COMPOSITION_KEY_CODE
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
  readonly disabled?: boolean
  readonly active?: boolean
  readonly error?: string | null
  readonly onEdit?: (value: string) => void
  readonly onSend?: () => void | Promise<void>
  readonly onRecording?: (active: boolean) => void
  readonly transcribe: TranscribeAudio
  readonly voiceBusy?: boolean
  /** Ends reply generation and narration on microphone takeover; omission leaves external work unchanged. */
  readonly onInterrupt?: () => void
}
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
  const onRecording = (active: boolean) => {
    props.onRecording?.(active)
    const field = input()
    if (
      active &&
      field?.ownerDocument.hasFocus() &&
      field.ownerDocument.activeElement === field.ownerDocument.body
    ) {
      field.focus({preventScroll: true})
    }
  }
  const dictation = useVoiceConversation({
    enabled: () => props.active !== false,
    onActive: onRecording,
    onInterrupt: () => props.onInterrupt?.(),
    onSend: sendVoice,
    paused: () => props.disabled === true || props.voiceBusy === true,
    prepareTranscription: () => (input) => props.transcribe(input),
  })
  const capturing = createMemo(() => {
    const state = dictation.state()
    return state !== 'idle' && state !== 'waiting'
  })
  const sendingBlocked = () => props.disabled || capturing()
  const handleMicrophone = () => {
    dictation.toggle()
    input()?.focus({preventScroll: true})
  }
  const handleInput: JSX.EventHandler<HTMLTextAreaElement, InputEvent> = (event) => {
    dictation.cancel()
    edit(event.currentTarget.value)
  }
  const handleKeyboard: JSX.EventHandler<HTMLFormElement, KeyboardEvent> = (event) => {
    if (event.key === 'Escape') {
      dictation.cancel()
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
    if (!disposed && props.active !== false && !sendingBlocked() && value().trim()) {
      await props.onSend?.()
    }
  }
  return (
    <form
      aria-label={props.label ?? '캐릭터 대화 전송'}
      aria-keyshortcuts="Control+Enter Meta+Enter"
      class="grid shrink-0 gap-2 pt-1"
      classList={{invisible: props.active === false}}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyboard}
    >
      <div
        role="group"
        aria-label={'메시지 입력'}
        class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-1 rounded-lg
        border border-solid border-stone-500/80 bg-white p-1
        focus-within:outline-solid focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-700"
      >
        <textarea
          ref={setInput}
          aria-label={props.inputLabel ?? '캐릭터에게 보낼 메시지'}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          placeholder={props.placeholder ?? '말 걸기'}
          rows={1}
          maxLength={MAXIMUM_LENGTH}
          disabled={props.disabled}
          class="box-border min-h-8 max-h-18 min-w-0 w-full resize-none appearance-none border-0
          bg-transparent px-1 py-1.5 [field-sizing:content]
          text-[13px] leading-5 text-stone-900 [font-family:inherit] placeholder:text-stone-500
          focus:outline-none disabled:opacity-50"
          value={value()}
          onInput={handleInput}
        />
        <div class="flex items-center justify-end gap-1">
          <SMicrophoneButton
            state={dictation.state()}
            continuous
            level={dictation.level()}
            onClick={handleMicrophone}
          />
          <SSpeechSendButton disabled={sendingBlocked() || !value().trim()} />
        </div>
      </div>
      <Show when={props.error ?? dictation.error()}>
        {(error) => (
          <p role="alert" class="m-0 text-xs text-red-700">
            {error() ?? ''}
          </p>
        )}
      </Show>
    </form>
  )
}
