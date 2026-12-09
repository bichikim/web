import {createMemo, For, Show} from 'solid-js'
import {SCommandSelect} from './SCommandSelect'
import {normalizeCommandNumber} from './valid-command-number'
import type {CommandField, CommandValues} from './command'
interface SCommandParametersProps {
  readonly fields: readonly CommandField[]
  readonly values: CommandValues
  readonly onChange: (key: keyof CommandValues, value: string) => void
}
export const SCommandParameters = (props: SCommandParametersProps) => (
  <For keyed={false} each={props.fields}>
    {(field) => {
      const value = createMemo(() => props.values[field().key])
      return (
        <Show
          when={field().number}
          fallback={
            <SCommandSelect
              label={field().label}
              options={field().options}
              value={value()}
              onChange={(selected) => props.onChange(field().key, selected)}
            />
          }
        >
          {(range) => (
            <label class="flex min-w-0 flex-col gap-1">
              <span class="truncate text-[10px] leading-3 text-muted">{field().label}</span>
              <Show when={field().detail}>
                <span class="break-keep text-xs text-muted">{field().detail}</span>
              </Show>
              <input
                type="number"
                class="s-select min-h-8 w-24 py-1 text-xs"
                aria-label={field().label}
                min={range().min}
                max={range().max}
                step={range().unit === 'daily' ? 'any' : range().step}
                inputmode={range().unit === 'daily' ? 'decimal' : undefined}
                disabled={range().max < range().min}
                value={value()}
                onInput={(event) => props.onChange(field().key, event.currentTarget.value)}
                onBlur={(event) =>
                  props.onChange(
                    field().key,
                    normalizeCommandNumber(range(), event.currentTarget.value),
                  )
                }
              />
            </label>
          )}
        </Show>
      )
    }}
  </For>
)
