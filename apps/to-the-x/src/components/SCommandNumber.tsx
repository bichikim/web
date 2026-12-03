import {Show} from 'solid-js'
import type {CommandNumberRange} from './command'
import {validCommandNumber} from './valid-command-number'

interface SCommandNumberProps {
  readonly detail?: string
  readonly id: string
  readonly label?: string
  readonly range: CommandNumberRange
  readonly onFill: (value: string) => void
  readonly onReturn: (event: KeyboardEvent) => void
}

export const SCommandNumber = (props: SCommandNumberProps) => {
  const maximum = () => String(props.range.max)
  return (
    <div
      role="group"
      aria-label={`${props.label ?? '수량'} 입력`}
      class="s-command-popup flex items-center gap-1"
    >
      <span
        id={props.id}
        class="s-stat flex min-h-7 flex-wrap items-center gap-x-2 px-2 text-muted"
      >
        {props.label ?? '수량'}
        <Show when={props.range.max >= props.range.min}>
          <span>{`${props.range.min}–${props.range.max}`}</span>
        </Show>
        <Show when={props.detail}>
          <span class="break-keep text-xs">{props.detail}</span>
        </Show>
      </span>
      <button
        id={`${props.id}-maximum`}
        type="button"
        class="s-choice min-h-7 px-2 py-0 text-xs focus:bg-panel focus:text-signal"
        disabled={!validCommandNumber(props.range, maximum())}
        onClick={() => props.onFill(maximum())}
        onKeyDown={(event) => props.onReturn(event)}
      >
        최대
      </button>
    </div>
  )
}
