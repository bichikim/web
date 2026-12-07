import {cx} from 'class-variance-authority'
import {createSignal, For, Show} from 'solid-js'
import {type JSX, Portal} from '@solidjs/web'
import type {SelectOption} from './select-types'
import {useSelect} from './use-select'
export type {SelectOption} from './select-types'
export interface SSelectProps<Value extends string = string> extends Pick<
  JSX.AriaAttributes,
  'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid'
> {
  /** Displayed options; omitted produces an unavailable control. */
  readonly options?: readonly SelectOption<Value>[]
  /** Selected value; omitted keeps selection locally. */
  readonly value?: Value
  /** Receives committed value changes; omitted still permits local selection. */
  readonly onChange?: (value: Value) => void
  /** Disables the trigger; omitted permits interaction. */
  readonly disabled?: boolean
  /** Text shown without a matching value; omitted shows no text. */
  readonly placeholder?: string
  /** Trigger ID for external labels; omitted generates a unique ID. */
  readonly id?: string
  /** Form field name; omitted does not submit a field. */
  readonly name?: string
  /** Form owner ID; omitted uses the enclosing form. */
  readonly form?: string
  /** UnoCSS classes for the trigger. */
  readonly class?: JSX.ButtonHTMLAttributes<HTMLButtonElement>['class']
  /** Layout classes for the container; omitted uses intrinsic width. */
  readonly containerClass?: string
}
const preventOptionFocus = (event: PointerEvent) => event.preventDefault()
export const SSelect = <Value extends string>(props: SSelectProps<Value>) => {
  const [trigger, setTrigger] = createSignal<HTMLButtonElement | null>(null)
  const [menu, setMenu] = createSignal<HTMLDivElement | null>(null)
  const selection = useSelect({
    disabled: () => props.disabled === true,
    items: () => props.options ?? [],
    menu,
    onChange: (value: Value) => props.onChange?.(value),
    trigger,
    value: () => props.value,
  })
  const triggerId = () => props.id ?? `${selection.id}-trigger`
  const anchor = `--${selection.id}`
  const handleChoice = (event: MouseEvent & {currentTarget: HTMLButtonElement}) => {
    const index =
      props.options?.findIndex((option) => option.value === event.currentTarget.value) ?? -1
    selection.choose(index)
  }
  return (
    <span class={cx('relative inline-flex min-w-0 max-w-full align-middle', props.containerClass)}>
      <button
        ref={setTrigger}
        type="button"
        id={triggerId()}
        role="combobox"
        value={selection.selected()?.value ?? ''}
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-labelledby']}
        aria-describedby={props['aria-describedby']}
        aria-invalid={props['aria-invalid']}
        aria-haspopup="listbox"
        aria-controls={selection.id}
        aria-expanded={selection.opened() ? 'true' : 'false'}
        aria-activedescendant={
          selection.opened() ? selection.optionId(selection.current()) : undefined
        }
        disabled={selection.disabled()}
        popovertarget={selection.id}
        onClick={selection.handleClick}
        onKeyDown={selection.handleKeyDown}
        style={{'--select-anchor': anchor}}
        class={[
          's-select inline-flex w-full min-w-0 max-w-full cursor-pointer items-center justify-between gap-3 text-left',
          'focus-visible:outline-2 focus-visible:outline-offset-3 disabled:cursor-not-allowed disabled:opacity-35',
          '[anchor-name:var(--select-anchor)] aria-expanded:border-signal aria-expanded:text-signal',
          props.class,
        ]}
      >
        <span class="min-w-0 flex-1 truncate">
          {selection.selected()?.label ?? props.placeholder ?? ''}
        </span>
        <svg
          class={['h-4 w-4 shrink-0', {'rotate-180': selection.opened()}]}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            class="fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5]"
            d="m6 9 6 6 6-6"
          />
        </svg>
      </button>
      <Show when={props.name}>
        <input
          type="hidden"
          name={props.name}
          form={props.form}
          disabled={selection.disabled()}
          value={selection.selected()?.value ?? ''}
        />
      </Show>
      <Portal>
        <div
          ref={setMenu}
          id={selection.id}
          popover="auto"
          role="listbox"
          aria-label={props['aria-label']}
          aria-labelledby={
            props['aria-label'] === undefined
              ? (props['aria-labelledby'] ?? triggerId())
              : undefined
          }
          aria-hidden={selection.opened() ? 'false' : 'true'}
          onBeforeToggle={selection.handleToggle}
          style={{'--select-anchor': anchor}}
          class={cx(
            'fixed inset-auto m-0 mt-1 max-h-64 w-max max-w-[calc(100vw-1.5rem)]',
            'overflow-y-auto overscroll-contain rounded-sm border border-line bg-panel p-1 text-paper',
            '[position-anchor:var(--select-anchor)] [min-width:min(anchor-size(width),calc(100vw-1.5rem))]',
            '[position-area:bottom_span-right] [position-try-fallbacks:flip-inline,flip-block]',
          )}
        >
          <For each={props.options}>
            {(option, index) => (
              <button
                id={selection.optionId(index())}
                type="button"
                role="option"
                value={option.value}
                aria-selected={selection.selectedIndex() === index() ? 'true' : 'false'}
                aria-disabled={option.disabled ? 'true' : undefined}
                disabled={option.disabled}
                tabindex={-1}
                class={cx(
                  'flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-sm border px-3 py-2',
                  'text-left text-sm text-paper aria-selected:text-signal',
                  'disabled:cursor-not-allowed disabled:opacity-35',
                  selection.current() === index()
                    ? 'border-signal/60 bg-ink'
                    : 'border-transparent bg-transparent',
                )}
                onPointerDown={preventOptionFocus}
                onPointerMove={() => selection.highlight(index())}
                onClick={handleChoice}
              >
                <span class="min-w-0 flex-1 whitespace-normal break-words">{option.label}</span>
                <svg
                  class={[
                    'h-4 w-4 shrink-0 text-signal',
                    {invisible: selection.selectedIndex() !== index()},
                  ]}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    class="fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5]"
                    d="m5 12 4 4L19 6"
                  />
                </svg>
              </button>
            )}
          </For>
        </div>
      </Portal>
    </span>
  )
}
