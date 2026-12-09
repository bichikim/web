import {createMemo, createSignal, Show} from 'solid-js'
import type {CommandOption} from './command'
import {SSelect} from './SSelect'
const MAX_OPTIONS = 64
export interface SCommandSelectProps {
  readonly label: string
  readonly options: readonly CommandOption[]
  readonly value: string
  readonly onChange: (value: string) => void
}
/** Large catalogues are searched before rendering shared, scrollable choices. */
export const SCommandSelect = (props: SCommandSelectProps) => {
  const [query, setQuery] = createSignal('')
  const choices = createMemo(() => {
    const matches = props.options
      .filter((option) => option.label.includes(query()))
      .slice(0, MAX_OPTIONS)
    const selected = props.options.find((option) => option.value === props.value)
    return selected !== undefined && !matches.some((option) => option.value === selected.value)
      ? [selected, ...matches]
      : matches
  })
  return (
    <label class="flex min-w-0 flex-col gap-1">
      <span class="truncate text-[10px] leading-3 text-muted">{props.label}</span>
      <Show when={props.options.length > MAX_OPTIONS}>
        <input
          class="s-select min-h-8 py-1 text-xs"
          type="search"
          aria-label={`${props.label} 검색`}
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
      </Show>
      <SSelect
        containerClass="w-full md:max-w-40"
        class="min-h-8 py-1 text-xs"
        aria-label={props.label}
        options={choices().map((option) =>
          option.detail === undefined
            ? option
            : {...option, label: `${option.label} · ${option.detail}`},
        )}
        value={props.value}
        onChange={props.onChange}
      />
    </label>
  )
}
