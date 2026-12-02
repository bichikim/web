import {Show} from 'solid-js'
import {TownReturn} from './TownReturn'

export type PreviewPhase = 'idle' | 'running' | 'stopping' | 'stopped' | 'stopFailed'

const stopLabels: Record<PreviewPhase, string> = {
  idle: '종료',
  running: '종료',
  stopFailed: '종료 오류',
  stopped: '종료됨',
  stopping: '종료 중…',
}

interface PreviewToolsProps {
  readonly town: boolean
  readonly phase: PreviewPhase
  readonly source: string | null
  readonly propsLabel: string | null
  readonly showAudio: boolean
  readonly audioEnabled: boolean
  readonly audioBusy: boolean
  readonly showPair: boolean
  readonly showGeometry: boolean
  readonly previewReady: boolean
  readonly pending: 'props' | 'pair' | null
  readonly onShowScript: () => void
  readonly onStop: () => void
  readonly onReturnToTitle: () => void
  readonly hasUnsavedChanges: () => boolean
  readonly onPauseGamepad: (paused: boolean) => void
  readonly onProps: () => void
  readonly onAudio: () => void
  readonly onPair: () => void
  readonly onOverlays: () => void
}

export function PreviewTools(props: PreviewToolsProps) {
  const running = () => props.phase === 'running'
  const canRequestPreview = () => running() && props.previewReady

  return (
    <div id="preview-tools" class="group-data-[view=game]:text-sm">
      <div
        class="flex flex-wrap items-center gap-2 mb-3 group-data-[view=game]:[&>button]:min-h-10
            group-data-[view=game]:[&>button]:rounded-md group-data-[view=game]:[&>button]:border
            group-data-[view=game]:[&>button]:border-solid
            group-data-[view=game]:[&>button]:border-[#53675c]
            group-data-[view=game]:[&>button]:bg-[#263b31] group-data-[view=game]:[&>button]:px-3
            group-data-[view=game]:[&>button]:text-[#fff7e6]"
      >
        <button
          id="view-script"
          type="button"
          aria-haspopup="dialog"
          aria-controls="script-dialog"
          onClick={() => props.onShowScript()}
          disabled={props.source === null}
        >
          Luau 코드
        </button>
        <button
          id="stop"
          type="button"
          class="group-data-[view=game]:hidden"
          disabled={!running()}
          aria-busy={props.phase === 'stopping' ? 'true' : undefined}
          onClick={() => props.onStop()}
        >
          {stopLabels[props.phase]}
        </button>
        <button
          id="change-props"
          type="button"
          disabled={!canRequestPreview() || props.pending === 'props'}
          hidden={props.propsLabel === null}
          onClick={() => props.onProps()}
        >
          {props.propsLabel}
        </button>
        <button
          id="enable-audio"
          type="button"
          disabled={!running() || props.audioBusy}
          hidden={!props.showAudio || props.phase === 'idle'}
          onClick={() => props.onAudio()}
        >
          {props.audioEnabled ? '소리 끄기' : '소리 켜기'}
        </button>
        <button
          id="click-pair"
          type="button"
          disabled={!canRequestPreview() || props.pending === 'pair'}
          hidden={!props.showPair}
          onClick={() => props.onPair()}
        >
          같은 프레임에 두 번 클릭
        </button>
      </div>
      <details id="overlay-menu" open={!props.town}>
        <summary
          class="hidden group-data-[view=game]:list-item group-data-[view=game]:cursor-pointer
              group-data-[view=game]:py-2"
        >
          공간 보기
        </summary>
        <fieldset
          id="preview-controls"
          aria-label="공간 보기"
          class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-0 p-0 group-data-[view=game]:my-2"
          disabled={!running()}
          onChange={() => props.onOverlays()}
        >
          <legend class="mb-1 group-data-[view=game]:hidden">공간 보기</legend>
          <label>
            <input id="show-grid" type="checkbox" checked={props.showGeometry} /> 격자 (1칸 = 1)
          </label>
          <label>
            <input id="show-occupancy" type="checkbox" checked={props.showGeometry} /> 점유 셀
            (노랑)
          </label>
          <label>
            <input id="show-guides" type="checkbox" checked={props.showGeometry} /> 기준점·오프셋
            (청록)
          </label>
          <label>
            <input id="show-models" type="checkbox" checked /> 모델
          </label>
        </fieldset>
      </details>
      <Show when={props.town}>
        <TownReturn
          running={running()}
          hasUnsavedChanges={props.hasUnsavedChanges}
          onPauseGamepad={props.onPauseGamepad}
          onReturnToTitle={props.onReturnToTitle}
        />
      </Show>
    </div>
  )
}
