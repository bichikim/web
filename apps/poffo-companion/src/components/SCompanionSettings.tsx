import {For, Show, untrack} from 'solid-js'
import {SPoffoMotionSettings} from './settings/SPoffoMotionSettings'
import {SPoffoSpeechSettings} from './settings/SPoffoSpeechSettings'
import {SPoffoTrackingBindings} from './settings/SPoffoTrackingBindings'
import {SPoffoTrackingSettings} from './settings/SPoffoTrackingSettings'
import {SPoffoVoiceSettings} from './settings/SPoffoVoiceSettings'
import {SPoffoTouchSettings} from './settings/SPoffoTouchSettings'
import {SPoffoLipSyncSettings} from './settings/SPoffoLipSyncSettings'
import type {ParameterSource} from '@winter-love/poffo-player'
import {SCharacterLibrary} from './SCharacterLibrary'
import {SCloudAccount} from './SCloudAccount'
import type {useLibrary, useWidget} from '../features/library'
import type {ConversationMode} from '../features/conversation'

interface SCompanionSettingsProps {
  readonly library: ReturnType<typeof useLibrary>
  readonly widget: ReturnType<typeof useWidget>
  readonly motions: readonly string[]
  readonly source: ParameterSource
  readonly cameraError: string | null
  readonly onTracking: () => void
  readonly onSessionChange?: () => void
}

const modes = [
  {id: 'cloud', label: '컴페니언 클라우드'},
  {id: 'local', label: '기기에서 실행'},
] as const

export const SCompanionSettings = (props: SCompanionSettingsProps) => {
  const library = untrack(() => props.library)
  const widget = untrack(() => props.widget)
  const settings = widget.settings
  const handleMode = (mode: ConversationMode) => widget.configure({mode})
  return (
    <div class="grid gap-6">
      <SCharacterLibrary library={library} />
      <section
        class="grid gap-3 border-t border-solid border-x-0 border-b-0 border-stone-200 pt-4"
        aria-label="대화 모델"
      >
        <h3 class="m-0 text-sm font-semibold">대화 모델</h3>
        <div class="grid grid-cols-2 gap-1 rounded-full bg-stone-100 p-1">
          <For each={modes}>
            {(mode) => (
              <button
                type="button"
                class="companion-button aria-pressed:bg-emerald-950 aria-pressed:text-white"
                aria-pressed={settings().mode === mode.id}
                onClick={() => handleMode(mode.id)}
              >
                {mode.label}
              </button>
            )}
          </For>
        </div>
        <Show
          when={settings().mode === 'cloud'}
          fallback={
            <p class="m-0 text-sm text-stone-600">
              처음 대화할 때 LFM2.5 모델 약 700MB를 내려받아요.
            </p>
          }
        >
          <SCloudAccount onSessionChange={props.onSessionChange} />
        </Show>
      </section>
      <details class="companion-ui-disclosure-panel">
        <summary class="companion-ui-disclosure">동작과 터치</summary>
        <div class="companion-ui-disclosure-content">
          <SPoffoMotionSettings
            motions={props.motions}
            value={settings().motionId}
            onChange={(motionId) => widget.configure({motionId})}
          />
          <SPoffoTrackingSettings
            pointerLabel="손가락 따라보기"
            value={settings().tracking}
            onChange={(tracking) => {
              props.onTracking()
              widget.configure({tracking})
            }}
          />
          <Show when={props.cameraError}>
            {(error) => (
              <p role="alert" class="m-0 text-sm text-red-800">
                {error()}
              </p>
            )}
          </Show>
          <Show when={settings().tracking !== undefined && settings().tracking !== 'off'}>
            <SPoffoTrackingBindings
              source={props.source}
              mode={settings().tracking}
              value={settings().trackingBindings}
              onChange={(trackingBindings) => widget.configure({trackingBindings})}
            />
          </Show>
          <SPoffoTouchSettings
            source={props.source}
            value={settings().speech.touch}
            onChange={(touch) => widget.configure({speech: {...settings().speech, touch}})}
          />
        </div>
      </details>
      <details class="companion-ui-disclosure-panel">
        <summary class="companion-ui-disclosure">말풍선과 립싱크</summary>
        <div class="companion-ui-disclosure-content">
          <SPoffoSpeechSettings
            value={settings().speech}
            onChange={(speech) => widget.configure({speech})}
          />
          <SPoffoLipSyncSettings
            source={props.source}
            value={settings().speech.lipsync}
            onChange={(lipsync) => widget.configure({speech: {...settings().speech, lipsync}})}
          />
        </div>
      </details>
      <details class="companion-ui-disclosure-panel">
        <summary class="companion-ui-disclosure">음성</summary>
        <div class="companion-ui-disclosure-content">
          <SPoffoVoiceSettings
            value={settings().speech.voice}
            onChange={(voice) => widget.configure({speech: {...settings().speech, voice}})}
          />
        </div>
      </details>
    </div>
  )
}
