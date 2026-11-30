import {For, Show, untrack} from 'solid-js'
import {SPoffoMotionSettings} from '@apps/wallpaper/components/SPoffoMotionSettings'
import {SPoffoSpeechSettings} from '@apps/wallpaper/components/SPoffoSpeechSettings'
import {SPoffoTrackingBindings} from '@apps/wallpaper/components/SPoffoTrackingBindings'
import {SPoffoTrackingSettings} from '@apps/wallpaper/components/SPoffoTrackingSettings'
import {SPoffoVoiceSettings} from '@apps/wallpaper/components/SPoffoVoiceSettings'
import {SPoffoTouchSettings} from '@apps/wallpaper/components/SPoffoTouchSettings'
import {SPoffoLipSyncSettings} from '@apps/wallpaper/components/SPoffoLipSyncSettings'
import type {ParameterSource} from '@apps/wallpaper/features/tracking/use-parameters'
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
      <details class="wallpaper-disclosure-panel">
        <summary class="wallpaper-disclosure">동작과 터치</summary>
        <div class="wallpaper-disclosure-content">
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
              assetId={library.selected().id}
              load={library.load}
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
      <details class="wallpaper-disclosure-panel">
        <summary class="wallpaper-disclosure">말풍선과 립싱크</summary>
        <div class="wallpaper-disclosure-content">
          <SPoffoSpeechSettings
            codex={false}
            value={settings().speech}
            onChange={(speech) => widget.configure({speech})}
          />
          <SPoffoLipSyncSettings
            sources={['off', 'speech', 'voice']}
            source={props.source}
            assetId={library.selected().id}
            load={library.load}
            value={settings().speech.lipsync}
            onChange={(lipsync) => widget.configure({speech: {...settings().speech, lipsync}})}
          />
        </div>
      </details>
      <details class="wallpaper-disclosure-panel">
        <summary class="wallpaper-disclosure">음성</summary>
        <div class="wallpaper-disclosure-content">
          <SPoffoVoiceSettings
            localOnly
            value={settings().speech.voice}
            onChange={(voice) => widget.configure({speech: {...settings().speech, voice}})}
          />
        </div>
      </details>
    </div>
  )
}
