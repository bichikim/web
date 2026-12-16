import {For, Show} from 'solid-js'
import {
  DEFAULT_TRACKING_OPTIONS,
  type PoffoTracking,
  type PoffoTrackingOptions,
  TRACKING_LIMITS,
} from '@winter-love/poffo-player/tracking/settings'
import {usesCamera} from '../../features/character-view/camera-tracking'
import {SButton} from '../controls/SButton'
import {SNumberInput} from '../controls/SNumberInput'

interface Field {
  readonly key: keyof typeof TRACKING_LIMITS
  readonly label: string
  readonly step: number
}

const positionFields: readonly Field[] = [
  {key: 'centerX', label: '정면 좌우', step: 0.05},
  {key: 'centerY', label: '정면 상하', step: 0.05},
]
const centerFields: readonly Field[] = [
  {key: 'headCenterX', label: '머리 정면 좌우', step: 1},
  {key: 'headCenterY', label: '머리 정면 상하', step: 1},
  {key: 'eyeCenterX', label: '눈동자 정면 좌우', step: 0.05},
  {key: 'eyeCenterY', label: '눈동자 정면 상하', step: 0.05},
]
const responseFields: readonly Field[] = [
  {key: 'headResponseX', label: '머리 좌우 반응', step: 0.1},
  {key: 'headResponseY', label: '머리 상하 반응', step: 0.1},
  {key: 'eyeResponseX', label: '눈동자 좌우 반응', step: 0.1},
  {key: 'eyeResponseY', label: '눈동자 상하 반응', step: 0.1},
]

interface SPoffoGazeAdjustmentProps {
  readonly mode?: PoffoTracking
  readonly value?: PoffoTrackingOptions
  readonly onChange: (options: PoffoTrackingOptions) => void
}

export const SPoffoGazeAdjustment = (props: SPoffoGazeAdjustmentProps) => {
  const calibration = () => (props.mode === 'camera' ? positionFields : centerFields)
  const renderField = ({key, label, step}: Field) => (
    <div class="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-2">
      <span>{label}</span>
      <SNumberInput
        label={label}
        max={TRACKING_LIMITS[key].max}
        min={TRACKING_LIMITS[key].min}
        step={step}
        value={props.value?.[key] ?? DEFAULT_TRACKING_OPTIONS[key]}
        onChange={(value) => props.onChange({...props.value, [key]: value})}
      />
    </div>
  )
  const handleReset = () => {
    const keys = new Set<string>(calibration().map(({key}) => key))
    props.onChange(
      Object.fromEntries(Object.entries(props.value ?? {}).filter(([key]) => !keys.has(key))),
    )
  }
  const fields = () => (
    <div class="grid min-w-0 gap-4 text-[13px]">
      <section aria-labelledby="gaze-center-title" class="grid gap-2">
        <h3 id="gaze-center-title" class="m-0 font-semibold">
          정면 위치
        </h3>
        <For each={calibration()}>{renderField}</For>
        <div class="flex">
          <SButton onClick={handleReset}>보정 초기화</SButton>
        </div>
      </section>
      <section aria-labelledby="gaze-response-title" class="grid gap-2">
        <h3 id="gaze-response-title" class="m-0 font-semibold">
          움직임 반응
        </h3>
        <For each={responseFields}>{renderField}</For>
      </section>
    </div>
  )
  return (
    <Show when={usesCamera(props.mode)} fallback={fields()}>
      <details class="companion-ui-disclosure-panel">
        <summary class="companion-ui-disclosure">보정 세부 조정</summary>
        <div class="companion-ui-disclosure-content">{fields()}</div>
      </details>
    </Show>
  )
}
