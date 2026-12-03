import {Show} from 'solid-js'
export interface SWarpOptionsProps {
  readonly force: boolean
  readonly blocked: boolean
  readonly onChange: (force: boolean) => void
}
export const SWarpOptions = (props: SWarpOptionsProps) => (
  <div class="flex flex-wrap items-center gap-3 text-xs text-muted">
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        checked={props.force}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />{' '}
      강행 워프
    </label>
    <Show when={props.blocked}>
      <span role="status" class="text-error">
        워프 거리 초과
      </span>
    </Show>
  </div>
)
