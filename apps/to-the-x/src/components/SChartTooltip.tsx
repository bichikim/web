import {Show} from 'solid-js'
export interface SChartTooltipProps {
  readonly name?: string
  readonly style?: Readonly<Record<string, string>>
}
export const SChartTooltip = (props: SChartTooltipProps) => (
  <Show when={props.name}>
    {(name) => (
      <div
        role="tooltip"
        style={props.style}
        class={[
          'pointer-events-none absolute left-[var(--hover-x)] top-[var(--hover-y)]',
          'border border-muted bg-ink px-2 py-1 text-xs text-paper',
        ].join(' ')}
      >
        {name()}
      </div>
    )}
  </Show>
)
