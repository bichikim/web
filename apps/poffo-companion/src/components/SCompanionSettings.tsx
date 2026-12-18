import {createEffect, createMemo, createSignal, Match, on, Show, Switch, untrack} from 'solid-js'
import {SPoffoMotionSettings} from './settings/SPoffoMotionSettings'
import {SPoffoGazeAdjustment} from './settings/SPoffoGazeAdjustment'
import {SPoffoTrackingBindings} from './settings/SPoffoTrackingBindings'
import {SPoffoTrackingSettings} from './settings/SPoffoTrackingSettings'
import {SPoffoVoiceSettings} from './settings/SPoffoVoiceSettings'
import {SPoffoTouchSettings} from './settings/SPoffoTouchSettings'
import {SPoffoLipSyncSettings} from './settings/SPoffoLipSyncSettings'
import type {ParameterSource} from '@winter-love/poffo-player'
import {trackingProfile} from '@winter-love/poffo-player/tracking/profile'
import {withTrackingProfile} from '@winter-love/poffo-player/tracking/with-profile'
import type {PoffoTrackingProfile} from '@winter-love/poffo-player/tracking/settings'
import {SCharacterLibrary} from './SCharacterLibrary'
import type {useLibrary, useWidget} from '../features/library'
import type {useFrameRateSetting} from '../features/character-view/use-frame-rate-setting'
import {usesCamera} from '../features/character-view/camera-tracking'
import {SSelect} from './controls/SSelect'
import {SButton} from './controls/SButton'
import {SSegmentedControl} from './controls/SSegmentedControl'
import {SSettingsEditor} from './controls/SSettingsEditor'
import {SSettingsPath} from './controls/SSettingsPath'
import {SCameraRecovery} from './camera/SCameraRecovery'
import type {CameraIssue} from './camera/recovery'
import type {useCompanionBackground, useCompanionTheme} from '../features/appearance'
import {SettingsNavigationContext, useSettingsNavigation} from '../features/settings-navigation'

interface SCompanionSettingsProps {
  readonly library: ReturnType<typeof useLibrary>
  readonly widget: ReturnType<typeof useWidget>
  readonly frameRate: ReturnType<typeof useFrameRateSetting>
  readonly motions: readonly string[]
  readonly source: ParameterSource
  readonly theme: ReturnType<typeof useCompanionTheme>
  readonly background: ReturnType<typeof useCompanionBackground>
  readonly cameraError: CameraIssue | null
  readonly calibrating?: boolean
  readonly onCalibrationStart: () => void
  readonly onClose: () => void
  readonly onRecoverCamera: () => void
}

const pages = [
  {label: '캐릭터', value: 'character'},
  {label: '화면', value: 'display'},
  {label: '동작', value: 'interaction'},
  {label: '시선', value: 'tracking'},
  {label: '립싱크', value: 'speech'},
  {label: '음성', value: 'voice'},
]

const motionPages = [
  {label: '기본 애니메이션', value: 'animation'},
  {label: '캐릭터 터치', value: 'touch'},
]

type DisplaySettingsProps = Pick<SCompanionSettingsProps, 'background' | 'frameRate' | 'theme'>

const SDisplaySettings = (props: DisplaySettingsProps) => (
  <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-[13px]">
    <span>테마</span>
    <SSegmentedControl
      label="테마"
      value={props.theme.value()}
      options={props.theme.options}
      onChange={props.theme.select}
    />
    <span>배경</span>
    <SSelect
      label="배경"
      value={props.background.value()}
      options={props.background.options}
      onChange={props.background.select}
    />
    <span class="whitespace-nowrap">캐릭터 최대 FPS</span>
    <SSelect
      label="캐릭터 최대 FPS"
      value={props.frameRate.value()}
      options={props.frameRate.options()}
      onChange={props.frameRate.select}
    />
  </div>
)

type GazeSettingsProps = Pick<
  SCompanionSettingsProps,
  'calibrating' | 'cameraError' | 'onCalibrationStart' | 'onRecoverCamera' | 'source' | 'widget'
>

const SGazeSettings = (props: GazeSettingsProps) => {
  const widget = untrack(() => props.widget)
  const settings = widget.settings
  const tracking = createMemo(() => trackingProfile(settings()))
  const configureTracking = (patch: PoffoTrackingProfile) =>
    widget.configure({trackingProfiles: withTrackingProfile(settings(), patch)})
  const [calibrationButton, setCalibrationButton] = createSignal<HTMLButtonElement | null>(null)
  createEffect(
    on(
      () => props.calibrating,
      (active, previous) => {
        if (!active && previous) {
          calibrationButton()?.focus()
        }
      },
    ),
  )
  return (
    <section aria-label="시선" class="grid min-w-0 gap-4">
      <SPoffoTrackingSettings
        pointerLabel="손가락 따라보기"
        value={settings().tracking}
        onChange={(tracking) => widget.configure({tracking})}
      />
      <Show when={usesCamera(settings().tracking)}>
        <SButton
          ref={setCalibrationButton}
          variant="primary"
          class="justify-self-start"
          onClick={() => props.onCalibrationStart()}
        >
          시선 보정
        </SButton>
      </Show>
      <Show when={usesCamera(settings().tracking) && props.cameraError}>
        {(error) => (
          <SCameraRecovery
            action={error().action}
            message={error().message}
            onRecover={props.onRecoverCamera}
          />
        )}
      </Show>
      <Show when={settings().tracking !== undefined && settings().tracking !== 'off'}>
        <SPoffoGazeAdjustment
          mode={settings().tracking}
          value={tracking().options}
          onChange={(options) => configureTracking({options})}
        />
        <SPoffoTrackingBindings
          source={props.source}
          mode={settings().tracking}
          value={tracking().bindings}
          onChange={(bindings) => configureTracking({bindings})}
        />
      </Show>
    </section>
  )
}

export const SCompanionSettings = (props: SCompanionSettingsProps) => {
  const library = untrack(() => props.library)
  const widget = untrack(() => props.widget)
  const settings = widget.settings
  const [content, setContent] = createSignal<HTMLDivElement | null>(null)
  const navigation = useSettingsNavigation(
    () => ({label: '설정', options: []}),
    () => content()?.scrollTo({top: 0}),
  )
  const renderMotionPage = (page: string) => (
    <Switch>
      <Match when={page === 'animation'}>
        <SPoffoMotionSettings
          motions={props.motions}
          value={settings().motionId}
          onChange={(motionId) => widget.configure({motionId})}
        />
      </Match>
      <Match when={page === 'touch'}>
        <SPoffoTouchSettings
          source={props.source}
          value={settings().speech.touch}
          onChange={(touch) => widget.configure({speech: {...settings().speech, touch}})}
        />
      </Match>
    </Switch>
  )
  const renderPage = (page: string) => (
    <Switch>
      <Match when={page === 'tracking'}>
        <SGazeSettings
          calibrating={props.calibrating}
          cameraError={props.cameraError}
          onCalibrationStart={props.onCalibrationStart}
          onRecoverCamera={props.onRecoverCamera}
          source={props.source}
          widget={widget}
        />
      </Match>
      <Match when={page === 'character'}>
        <SCharacterLibrary library={library} />
      </Match>
      <Match when={page === 'display'}>
        <SDisplaySettings
          background={props.background}
          frameRate={props.frameRate}
          theme={props.theme}
        />
      </Match>
      <Match when={page === 'interaction'}>
        <SSettingsEditor label="동작 항목" options={motionPages} searchable={false}>
          {renderMotionPage}
        </SSettingsEditor>
      </Match>
      <Match when={page === 'speech'}>
        <SPoffoLipSyncSettings
          source={props.source}
          value={settings().speech.lipsync}
          onChange={(lipsync) => widget.configure({speech: {...settings().speech, lipsync}})}
        />
      </Match>
      <Match when={page === 'voice'}>
        <SPoffoVoiceSettings
          value={settings().speech.voice}
          voiceProfileId={settings().voiceProfileId}
          onChange={(voice) => widget.configure({speech: {...settings().speech, voice}})}
          onVoiceProfileChange={(voiceProfileId) => widget.configure({voiceProfileId})}
        />
      </Match>
    </Switch>
  )
  return (
    <SettingsNavigationContext.Provider value={navigation}>
      <div class="grid max-h-[min(48rem,90dvh)] min-w-0 grid-rows-[auto_minmax(0,1fr)]">
        <header class="flex min-w-0 items-center gap-2 border-0 border-b border-solid border-ui-line px-3 py-2">
          <SSettingsPath />
          <button type="button" class="companion-button shrink-0" onClick={() => props.onClose()}>
            닫기
          </button>
        </header>
        <div
          ref={setContent}
          class="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4"
          aria-busy={navigation.pending()}
          inert={navigation.pending()}
        >
          <SSettingsEditor
            label="설정 항목"
            listLabel="설정 목록"
            options={pages}
            searchable={false}
          >
            {renderPage}
          </SSettingsEditor>
        </div>
      </div>
    </SettingsNavigationContext.Provider>
  )
}
