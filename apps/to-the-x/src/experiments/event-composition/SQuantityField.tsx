import {Show} from 'solid-js'
import {MAX_QUANTITY} from './limits'
export interface SQuantityFieldProps {
  readonly invalid?: boolean
  readonly label: string
  readonly value?: number
  readonly minimum?: number
  readonly maximum?: number
  readonly disabled?: boolean
  readonly readOnly?: boolean
  readonly step?: number
  readonly showRange?: boolean
  readonly onInput?: (value: number) => void
}
export const SQuantityField = (props: SQuantityFieldProps) => (
  <label class="grid min-w-0 gap-2 text-sm text-muted">
    <span class="flex items-center justify-between gap-2">
      <span>{props.label}</span>
      <Show when={props.showRange}>
        <span class="text-xs tabular-nums" aria-hidden="true">
          {props.minimum ?? 0}–{props.maximum ?? MAX_QUANTITY}
        </span>
      </Show>
    </span>
    <input
      class={[
        's-select w-full min-w-0 font-mono tabular-nums disabled:opacity-35',
        {'border-error': props.invalid === true},
      ]}
      aria-invalid={props.invalid ? 'true' : undefined}
      type="number"
      inputmode={props.step !== undefined && props.step < 1 ? 'decimal' : 'numeric'}
      step={props.step ?? 1}
      min={props.minimum ?? 0}
      max={props.maximum ?? MAX_QUANTITY}
      value={Number.isFinite(props.value) ? props.value : ''}
      disabled={props.disabled}
      readonly={props.readOnly}
      onInput={(event) => props.onInput?.(event.currentTarget.valueAsNumber)}
    />
  </label>
)
