import {Show} from 'solid-js'
import type {CommandBlock} from './use-command-input'
interface SCommandTokenProps {
  readonly block: CommandBlock
  readonly editing?: boolean
  readonly onEdit?: () => void
  readonly onRemove?: () => void
}
export const SCommandToken = (props: SCommandTokenProps) => (
  <span class="s-command-block">
    <button
      type="button"
      disabled={props.onEdit === undefined}
      class={[
        'min-h-7 min-w-0 cursor-pointer truncate bg-transparent px-2 text-xs ',
        'text-signal focus-visible:outline-signal',
      ].join('')}
      aria-pressed={(props.editing ?? false) ? 'true' : 'false'}
      onClick={() => props.onEdit?.()}
    >
      {props.block.label}
    </button>
    <Show when={props.onRemove}>
      <button
        type="button"
        class={[
          'min-h-7 shrink-0 cursor-pointer bg-transparent px-1 text-xs text-muted ',
          'hover:text-paper focus-visible:outline-signal',
        ].join('')}
        aria-label={`${props.block.label} 삭제`}
        onClick={() => props.onRemove?.()}
      >
        ×
      </button>
    </Show>
  </span>
)
