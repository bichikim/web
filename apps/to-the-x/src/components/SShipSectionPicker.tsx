import {createMemo, Show} from 'solid-js'
import {BALANCE} from '../game/balance'
import type {ShipSection} from '../rendering/ship-deck-layout'
import {SSelect} from './SSelect'

interface SShipSectionPickerProps {
  /** Number of completed rings that can be inspected. */
  readonly count: number
  /** Section shown in the picker and its module space usage. */
  readonly section: ShipSection
  /** Selects a ring in the current view. */
  readonly onSelect: (index: number) => void
}

export const SShipSectionPicker = (props: SShipSectionPickerProps) => {
  const options = createMemo(() =>
    Array.from({length: props.count}, (_, index) => ({
      label: `구간 ${index + 1}`,
      value: String(index),
    })),
  )
  return (
    <div role="group" aria-label="구간" class="flex items-center gap-1">
      <button
        type="button"
        class="s-button h-8 min-h-0 w-8 p-0"
        aria-label={`구간 ${Math.max(1, props.section.index)}`}
        disabled={props.section.index === 0}
        onClick={() => props.onSelect(props.section.index - 1)}
      >
        ‹
      </button>
      <SSelect
        aria-label="구간"
        class="min-h-8 bg-panel px-2 py-1 text-xs"
        options={options()}
        value={String(props.section.index)}
        disabled={props.count <= 1}
        onChange={(value) => props.onSelect(Number(value))}
      />
      <button
        type="button"
        class="s-button h-8 min-h-0 w-8 p-0"
        aria-label={`구간 ${Math.min(props.count, props.section.index + 2)}`}
        disabled={props.section.index + 1 >= props.count}
        onClick={() => props.onSelect(props.section.index + 1)}
      >
        ›
      </button>
      <Show when={props.count > 1}>
        <span class="ml-2 whitespace-nowrap text-xs text-muted">
          모듈 공간{' '}
          <span class="ml-1 font-mono text-paper">
            {props.section.used} / {BALANCE.moduleSectionSpace}
          </span>
        </span>
      </Show>
    </div>
  )
}
