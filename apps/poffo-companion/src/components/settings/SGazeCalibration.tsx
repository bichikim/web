import {createSignal, For, onMount, Show} from 'solid-js'
import {
  DEFAULT_TRACKING_OPTIONS,
  type PoffoTrackingOptions,
  TRACKING_LIMITS,
} from '@winter-love/poffo-player/tracking/settings'
import type {FacePosition} from '@winter-love/vision-tracking'
import {
  cameraCalibrationCenter,
  type CameraTrackingMode,
} from '../../features/character-view/camera-tracking'
import {SButton} from '../controls/SButton'
import {SSwitch} from '../controls/SSwitch'
import {SCameraRecovery} from '../camera/SCameraRecovery'
import type {CameraIssue} from '../camera/recovery'

interface SGazeCalibrationProps {
  readonly cameraError: CameraIssue | null
  readonly face: () => FacePosition | null
  readonly mode: CameraTrackingMode
  readonly value: PoffoTrackingOptions
  readonly onCancel: () => void
  readonly onChange: (value: PoffoTrackingOptions) => void
  readonly onRecoverCamera: () => void
  readonly onSave: () => void
}

const PERCENT = 100
const AXES = [
  {direction: 'cameraDirectionX', gain: 'cameraGainX', label: '좌우'},
  {direction: 'cameraDirectionY', gain: 'cameraGainY', label: '상하'},
] as const

export const SGazeCalibration = (props: SGazeCalibrationProps) => {
  const [heading, setHeading] = createSignal<HTMLHeadingElement | null>(null)
  onMount(() => heading()?.focus({preventScroll: true}))
  const center = () => cameraCalibrationCenter(props.mode, props.face())
  const subject = () => (props.mode === 'camera-pose' ? '머리·눈' : '얼굴')
  const status = () => (center() === null ? `${subject()}을 찾는 중…` : `${subject()} 인식됨`)
  const handleCenter = () => {
    const current = center()
    if (current !== null) {
      props.onChange({...props.value, ...current})
    }
  }

  return (
    <section class="grid min-w-0 gap-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <header class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 ref={setHeading} tabindex={-1} class="m-0 text-base font-semibold outline-none">
          시선 보정
        </h2>
        <Show when={props.cameraError === null}>
          <span role="status" class="text-xs text-ui-muted">
            {status()}
          </span>
        </Show>
      </header>
      <Show when={props.cameraError}>
        {(error) => (
          <SCameraRecovery
            action={error().action}
            message={error().message}
            onRecover={props.onRecoverCamera}
          />
        )}
      </Show>
      <p class="m-0 text-sm leading-5 text-ui-muted">
        {props.mode === 'camera-pose'
          ? '고개와 눈을 움직이며 캐릭터 반응을 맞추세요.'
          : '얼굴을 움직이며 따라오는 정도를 맞추세요.'}
      </p>
      <div class="grid gap-2">
        <For each={AXES}>
          {({direction, gain, label}) => {
            const sliderLabel = `${label} 따라가기`
            const invertLabel = `${label} 반전`
            const value = () =>
              Math.round((props.value[gain] ?? DEFAULT_TRACKING_OPTIONS[gain]) * PERCENT)
            return (
              <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                <label class="grid min-w-0 gap-1 text-sm">
                  <span class="flex items-center justify-between gap-2">
                    <span>{sliderLabel}</span>
                    <span aria-hidden="true" class="tabular-nums text-ui-muted">
                      {value()}%
                    </span>
                  </span>
                  <input
                    aria-label={sliderLabel}
                    aria-valuetext={`${value()}%`}
                    class="m-0 h-8 min-w-0 w-full cursor-pointer accent-ui-accent"
                    max={TRACKING_LIMITS[gain].max * PERCENT}
                    min={TRACKING_LIMITS[gain].min * PERCENT}
                    onInput={(event) => {
                      props.onChange({
                        ...props.value,
                        [gain]: event.currentTarget.valueAsNumber / PERCENT,
                      })
                    }}
                    step={5}
                    type="range"
                    value={value()}
                  />
                </label>
                <div class="flex items-center gap-2 text-xs text-ui-muted">
                  <span aria-hidden="true">반전</span>
                  <SSwitch
                    label={invertLabel}
                    checked={props.value[direction] === -1}
                    onChange={(checked) =>
                      props.onChange({...props.value, [direction]: checked ? -1 : 1})
                    }
                  />
                </div>
              </div>
            )
          }}
        </For>
      </div>
      <footer class="flex flex-wrap items-center justify-between gap-2">
        <SButton variant="secondary" disabled={center() === null} onClick={handleCenter}>
          정면 맞추기
        </SButton>
        <div class="flex gap-1">
          <SButton onClick={props.onCancel}>취소</SButton>
          <SButton
            variant="primary"
            disabled={props.cameraError !== null}
            onClick={() => props.onSave()}
          >
            저장
          </SButton>
        </div>
      </footer>
    </section>
  )
}
