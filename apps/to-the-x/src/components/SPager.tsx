import {Show} from 'solid-js'
export interface SPagerProps {
  readonly page: number
  readonly pages: number
  readonly onChange: (page: number) => void
  readonly label: string
}
export const SPager = (props: SPagerProps) => (
  <Show when={props.pages > 1}>
    <nav class="flex shrink-0 items-center justify-end gap-2" aria-label={props.label}>
      <button
        type="button"
        class="s-button min-h-6 px-2 py-0"
        disabled={props.page <= 0}
        aria-label={`${props.label} 이전`}
        onClick={() => props.onChange(props.page - 1)}
      >
        ‹
      </button>
      <span class="s-stat text-xs">
        {props.page + 1}/{props.pages}
      </span>
      <button
        type="button"
        class="s-button min-h-6 px-2 py-0"
        disabled={props.page + 1 >= props.pages}
        aria-label={`${props.label} 다음`}
        onClick={() => props.onChange(props.page + 1)}
      >
        ›
      </button>
    </nav>
  </Show>
)
