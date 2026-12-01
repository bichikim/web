import {createMemo, Show} from 'solid-js'
import type {useCharacterConversation} from '@winter-love/character-conversation'
import type {VoiceStatus} from '@winter-love/voice-readout/readout'
import type {TranscribeAudio} from '@winter-love/speech-input'
import {SSpeechMarkdown} from './SSpeechMarkdown'
import {SSpeechComposer} from './SSpeechComposer'
import {SSpeechVoiceActivity} from './SSpeechVoiceActivity'

interface SCharacterSpeechProps {
  readonly chat: ReturnType<typeof useCharacterConversation>
  readonly wrap?: boolean
  readonly transcribe: TranscribeAudio
  readonly voiceState?: VoiceStatus
  readonly voiceNotice?: string
  readonly onRecording?: (active: boolean) => void
  readonly onVoiceToggle?: () => void
}
export const SCharacterSpeech = (props: SCharacterSpeechProps) => {
  const voiceBusy = createMemo(() => props.voiceState !== undefined && props.voiceState !== 'idle')
  return (
    <aside
      role="status"
      aria-label={'캐릭터 대화'}
      aria-live="polite"
      class="flex max-h-[min(56dvh,250px)] min-w-0 flex-col overflow-hidden rounded-xl border border-solid
        border-teal-300 bg-teal-50 p-3 text-stone-800 shadow-md"
    >
      <header class="-mt-1 mb-1 shrink-0 text-xs font-medium">캐릭터와 대화</header>
      <div class="flex min-h-0 min-w-0 flex-col gap-1">
        <Show when={props.chat.response()}>
          {(response) => (
            <div
              data-speech-body
              role="region"
              aria-label={'캐릭터 응답'}
              tabIndex={0}
              data-wrap={props.wrap ?? true}
              class="min-h-0 max-h-[35dvh] min-w-0 overflow-auto overscroll-contain
                text-[13px] leading-5 data-[wrap=true]:overflow-x-hidden"
            >
              <SSpeechMarkdown source={response()} wrap={props.wrap ?? true} />
            </div>
          )}
        </Show>
        <Show when={props.onVoiceToggle || props.chat.busy()}>
          <footer class="mt-1 flex min-h-6 shrink-0 items-center justify-end gap-1.5 text-[11px] leading-4">
            <SSpeechVoiceActivity state={props.voiceState} onToggle={props.onVoiceToggle} />
            <Show when={props.chat.busy()}>
              <span class="whitespace-nowrap font-medium text-teal-800">{'답변 중'}</span>
            </Show>
          </footer>
        </Show>
        <Show when={props.chat.busy()}>
          <div class="flex shrink-0 items-center gap-2 text-xs text-stone-600">
            <span role="status" class="min-w-0 flex-1">
              {props.chat.notice() ?? ''}
            </span>
            <button
              type="button"
              class="companion-ui-file-button"
              onClick={() => props.chat.cancel()}
            >
              {'취소'}
            </button>
          </div>
        </Show>
        <SSpeechComposer
          transcribe={props.transcribe}
          voiceBusy={voiceBusy()}
          value={props.chat.draft()}
          disabled={props.chat.busy()}
          onEdit={props.chat.edit}
          onSend={props.chat.send}
          onInterrupt={props.chat.interrupt}
          onRecording={props.onRecording}
          error={props.chat.error()}
        />
        <Show when={props.voiceNotice}>
          {(notice) => (
            <div class="flex shrink-0 items-center gap-2 text-[11px] text-stone-600">
              <span class="min-w-0 flex-1">{notice() ?? ''}</span>
            </div>
          )}
        </Show>
      </div>
    </aside>
  )
}
