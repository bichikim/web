import {createMemo, For, Show} from 'solid-js'
import type {CommandSuggestion} from './command-suggestions'
interface SCommandChoicesProps {
  readonly id: string
  readonly label: string
  readonly options: readonly CommandSuggestion[]
  readonly current?: number
  readonly onSelect?: (option: CommandSuggestion) => void
}
interface CommandChoice {
  readonly option: CommandSuggestion
  readonly position: number
}
const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === ' ') {
    event.preventDefault()
  }
}
export const SCommandChoices = (props: SCommandChoicesProps) => {
  const groups = createMemo(() => {
    const grouped = new Map<string, CommandChoice[]>()
    props.options.forEach((option, position) => {
      const entries = grouped.get(option.group) ?? []
      entries.push({option, position})
      grouped.set(option.group, entries)
    })
    return [...grouped].map(([label, entries]) => ({entries, label}))
  })
  return (
    <ul
      id={props.id}
      role="listbox"
      aria-label={props.label}
      class="s-command-popup max-h-[40dvh] overflow-y-auto overscroll-contain"
      onKeyDown={handleKeyDown}
    >
      <For each={groups()}>
        {(group) => (
          <li role="group" aria-label={group.label} class="mt-3 first:mt-0">
            <div
              class={[
                'pointer-events-none flex cursor-default select-none items-center gap-3 ',
                'px-2 pb-2 pt-1 font-sans text-[10px] tracking-widest text-muted',
              ].join('')}
            >
              <span class="shrink-0">{group.label}</span>
              <span aria-hidden="true" class="h-px flex-1 bg-line" />
            </div>
            <ul
              role="presentation"
              class="m-0 grid list-none grid-cols-2 gap-1 pb-1 pl-3 pr-0 pt-0 md:grid-cols-3"
            >
              <For each={group.entries}>
                {(entry) => (
                  <li role="presentation">
                    <button
                      id={`${props.id}-${entry.position}`}
                      type="button"
                      role="option"
                      aria-selected={(props.current ?? 0) === entry.position ? 'true' : 'false'}
                      class={[
                        [
                          's-button min-h-7 w-full flex-col items-start gap-0.5',
                          'border-transparent px-2 py-1 text-left text-xs',
                        ].join(' '),
                        {'bg-panel text-signal': (props.current ?? 0) === entry.position},
                      ]}
                      onClick={() => props.onSelect?.(entry.option)}
                    >
                      {entry.option.label}
                      <Show when={entry.option.detail}>
                        <span class="break-keep text-[10px] text-muted">{entry.option.detail}</span>
                      </Show>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </li>
        )}
      </For>
    </ul>
  )
}
