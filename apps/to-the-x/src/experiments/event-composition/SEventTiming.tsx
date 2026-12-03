import {For} from 'solid-js'
import {SQuantityField} from './SQuantityField'
import type {EventDraft} from './types'
const NUMBER_FIELDS = [
  {key: 'workload', label: '작업량', minimum: 1},
  {key: 'rate', label: '턴당 투입량', minimum: 1},
  {key: 'minimumTurns', label: '최소 소요 턴', minimum: 0},
] as const
export interface SEventTimingProps {
  readonly draft: Omit<EventDraft, 'preset'>
  readonly deadline: number
  readonly invalid: (field: keyof Omit<EventDraft, 'preset'>) => boolean
  readonly onQuantity: (field: 'workload' | 'rate' | 'minimumTurns', value: number) => void
  readonly onDeadline: (value: number) => void
  readonly onUnlimited: (event: Event & {currentTarget: HTMLInputElement}) => void
}
export const SEventTiming = (props: SEventTimingProps) => (
  <>
    <div class="grid grid-cols-2 gap-4">
      <For each={NUMBER_FIELDS}>
        {(field) => (
          <SQuantityField
            label={field.label}
            minimum={field.minimum}
            value={props.draft[field.key]}
            invalid={props.invalid(field.key)}
            onInput={(value) => props.onQuantity(field.key, value)}
          />
        )}
      </For>
      <SQuantityField
        label="기한"
        minimum={1}
        value={props.deadline}
        invalid={props.invalid('deadline')}
        disabled={props.draft.deadline === null}
        onInput={props.onDeadline}
      />
    </div>
    <div class="flex flex-wrap gap-x-5 gap-y-3 text-sm">
      <label class="flex min-h-10 items-center gap-2">
        <input
          class="accent-signal"
          type="checkbox"
          checked={props.draft.deadline === null}
          onChange={(event) => props.onUnlimited(event)}
        />
        기한 없음
      </label>
    </div>
  </>
)
