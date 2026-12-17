import {type ComponentProps, createMemo, Show} from 'solid-js'
import {
  type ConversationMessage,
  segmentText,
  type useCharacterConversation,
} from '@winter-love/character-conversation'
import type {TranscribeAudio} from '@winter-love/speech-input'
import {COMPANION_SPEECH_SEGMENTATION, type useCompanionVoice} from '../../features/voice/use-voice'
import {removeResetCommand, THINKING_NOTICE} from '../../features/conversation'
import {SSpinner} from '../controls/SSpinner'
import {SConversationHistory} from './SConversationHistory'
import {SSpeechComposer} from './SSpeechComposer'
import {SSpeechVoiceActivity} from './SSpeechVoiceActivity'

interface SCharacterSpeechProps {
  readonly actions: ComponentProps<typeof SSpeechComposer>['actions']
  readonly actionsLoading?: boolean | undefined
  readonly chat: ReturnType<typeof useCharacterConversation>
  readonly checkingAccount?: boolean
  readonly transcribe: TranscribeAudio
  readonly voice: ReturnType<typeof useCompanionVoice>
  readonly onRecording?: (active: boolean) => void
  readonly onSend?: () => void | Promise<void>
  readonly onReset: () => void | Promise<void>
  readonly onToggleAction: ComponentProps<typeof SSpeechComposer>['onToggleAction']
  readonly resetting: boolean
  readonly onLoginRequired?: (() => void) | undefined
}
export const SCharacterSpeech = (props: SCharacterSpeechProps) => {
  const voiceBusy = createMemo(() => props.voice.status() !== 'idle')
  const archiveBusy = () => props.checkingAccount === true || props.chat.archiveBusy()
  const resetDisabled = () =>
    props.resetting || props.chat.busy() || (archiveBusy() && !props.chat.canResetWhileOpening())
  const sendDisabled = () => {
    const draft = props.chat.draft()
    const resetsCached = props.chat.canResetWhileOpening() && removeResetCommand(draft) !== draft
    return props.resetting || props.chat.busy() || (!resetsCached && archiveBusy())
  }
  const paused = createMemo(() => props.voice.status() === 'paused')
  const reading = createMemo(
    () => {
      const playback = props.voice.playback()
      if (playback === null || paused() || playback.spokenOffset === null) {
        return undefined
      }
      const {message, offset, spokenOffset} = playback
      const position = spokenOffset ?? offset
      const segmentation =
        spokenOffset === undefined ? COMPANION_SPEECH_SEGMENTATION : {sentenceBySentence: true}
      const sentence = segmentText({...message, ...segmentation}).find(
        ({end, start}) => start <= position && end > position,
      )
      return sentence === undefined
        ? undefined
        : {end: sentence.end, id: message.id, start: sentence.start, text: message.text}
    },
    undefined,
    {
      equals: (left, right) =>
        left?.id === right?.id &&
        left?.start === right?.start &&
        left?.end === right?.end &&
        left?.text === right?.text,
    },
  )
  const pendingReading = () => {
    const message = props.chat.message()
    const active = reading()
    return message?.complete === false && message.id === active?.id ? active : undefined
  }
  const replyReading = (reply: ConversationMessage) => {
    const active = reading()
    return active?.id === props.chat.voiceFor(reply)?.id ? active : undefined
  }
  const interrupt = () => {
    props.chat.interrupt()
    props.voice.clear()
  }
  const replyAction = (reply: ConversationMessage) => {
    const message = props.chat.voiceFor(reply)
    return (
      <Show when={message !== undefined && props.voice.canPlay(message) ? message : undefined}>
        {(selected) => (
          <SSpeechVoiceActivity
            state={props.voice.selected()?.id === selected().id ? props.voice.status() : undefined}
            onCancel={props.voice.clear}
            onToggle={() => props.voice.toggleMessage(selected())}
          />
        )}
      </Show>
    )
  }
  return (
    <aside aria-label="캐릭터 대화" class="pointer-events-none relative min-w-0">
      <div class="absolute inset-x-0 bottom-full flex min-w-0 flex-col gap-1.5 pb-4">
        <Show
          when={props.chat.archiveBusy() && !props.resetting && props.chat.messages().length === 0}
        >
          <span
            role="status"
            class="mx-2 flex w-fit items-center gap-2 rounded-lg bg-ui-panel px-2.5 py-1.5 text-xs text-ui-text"
          >
            <SSpinner /> 대화 불러오는 중…
          </span>
        </Show>
        <SConversationHistory
          messages={props.chat.messages()}
          onLoadOlder={props.chat.hasOlder() ? props.chat.older : undefined}
          pendingNotice={props.chat.busy() ? props.chat.notice() || THINKING_NOTICE : undefined}
          pendingReading={pendingReading()}
          pendingText={props.chat.partial()?.text}
          onCancel={props.chat.saving() ? undefined : props.chat.cancel}
          replyAction={replyAction}
          replyReading={replyReading}
        />
        <Show when={props.voice.error()}>
          {(notice) => (
            <div
              role="alert"
              class="mx-2 rounded-lg bg-ui-danger-surface px-2 py-1 text-xs text-ui-danger"
            >
              {notice()}
            </div>
          )}
        </Show>
        <Show when={props.chat.saveError()}>
          {(message) => (
            <div
              class="pointer-events-auto mx-2 flex flex-wrap items-center gap-2 rounded-lg
                bg-ui-danger-surface px-2 py-1 text-xs text-ui-danger"
              role="status"
            >
              <span>{message()}</span>
              <button
                class="companion-ui-file-button"
                type="button"
                disabled={props.resetting || props.chat.busy() || props.chat.archiveBusy()}
                onClick={() => props.chat.retrySave()}
              >
                저장 다시 시도
              </button>
            </div>
          )}
        </Show>
        <Show when={props.resetting}>
          <p
            class="mx-2 my-0 flex items-center gap-2 self-start rounded-lg border border-solid
              border-ui-border bg-ui-panel px-2.5 py-1.5 text-sm text-ui-text"
            role="status"
          >
            <SSpinner />
            대화 초기화 중…
          </p>
        </Show>
      </div>
      <SSpeechComposer
        actions={props.actions}
        actionsLoading={props.actionsLoading}
        onToggleAction={props.onToggleAction}
        transcribe={props.transcribe}
        voiceBusy={voiceBusy()}
        value={props.chat.draft()}
        sendDisabled={sendDisabled()}
        resetDisabled={resetDisabled()}
        resetting={props.resetting}
        onEdit={props.chat.edit}
        onSend={props.onSend ?? props.chat.send}
        onReset={props.onReset}
        onLoginRequired={props.onLoginRequired}
        onInterrupt={interrupt}
        onRecording={props.onRecording}
        error={props.chat.error()}
      />
    </aside>
  )
}
