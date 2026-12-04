import {useTranslations} from './locale/use-translations'
import {createEffect, createSignal, createUniqueId, For, type JSX, Show} from 'solid-js'
import {SIcon} from './SIcon'
import {SSelectOption} from './SSelectOption'
import {STooltip} from './STooltip'
import {useSelect} from './use-select'

interface SSelectProps<Value extends string> {
  readonly highlighted?: boolean
  readonly icon?: JSX.Element
  readonly label: string
  readonly options: readonly Value[]
  readonly optionLabel?: (value: Value) => string
  readonly tooltip?: string
  readonly variant?: 'button' | 'field'
  readonly value?: Value
  readonly onChange?: (value: Value) => void
}

export const SSelect = <Value extends string>(props: SSelectProps<Value>) => {
  const t = useTranslations()
  const id = `select-${createUniqueId()}`
  const [trigger, setTrigger] = createSignal<HTMLButtonElement | null>(null)
  const [popup, setPopup] = createSignal<HTMLDivElement | null>(null)
  const selection = useSelect({
    onChange: (value) => props.onChange?.(value),
    get optionLabel() {
      return props.optionLabel
    },
    options: () => props.options,
    value: () => props.value,
  })
  const displayValue = (): string => {
    const current = selection.value()
    return current === undefined ? t('선택 항목 없음') : selection.optionLabel(current)
  }
  createEffect(() => {
    const panel = popup()
    const source = trigger()
    if (panel !== null && source !== null) {
      panel.showPopover({source})
    }
  })
  createEffect(() => {
    const index = selection.activeIndex()
    popup()?.querySelectorAll('[role="option"]')[index]?.scrollIntoView({block: 'nearest'})
  })
  const handleKeyboard = (event: KeyboardEvent): void => {
    if (selection.keyboard(event)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const handleDismiss = (event: ToggleEvent & {currentTarget: HTMLDivElement}): void => {
    if (event.newState === 'closed' && event.currentTarget.isConnected) {
      selection.dismiss()
    }
  }
  const renderTrigger = (description?: string): JSX.Element => (
    <button
      aria-activedescendant={
        selection.expanded() ? `${id}-option-${selection.activeIndex()}` : undefined
      }
      aria-controls={selection.expanded() ? id : undefined}
      aria-describedby={description}
      aria-expanded={selection.expanded()}
      aria-haspopup="listbox"
      aria-label={props.label}
      class="ui-focus inline-flex items-center [anchor-name:var(--select-anchor)]
          data-[highlighted=true]:bg-tree-background data-[highlighted=true]:text-tree-icon
          data-[highlighted=true]:enabled:hover:bg-tree-hover data-[highlighted=true]:enabled:hover:text-tree-icon"
      classList={{
        'justify-between gap-3': props.icon === undefined,
        'ui-document-button min-w-26 max-w-64':
          props.icon === undefined && props.variant !== 'field',
        'ui-icon-button': props.icon !== undefined,
        'ui-input h-10 w-full': props.icon === undefined && props.variant === 'field',
      }}
      data-highlighted={props.highlighted === true ? 'true' : undefined}
      disabled={props.options.length === 0}
      onBlur={selection.dismiss}
      onClick={selection.toggle}
      onKeyDown={handleKeyboard}
      ref={setTrigger}
      role="combobox"
      type="button"
    >
      <span classList={{'sr-only': props.icon !== undefined, truncate: props.icon === undefined}}>
        {displayValue()}
      </span>
      <Show
        when={props.icon !== undefined}
        fallback={
          <span
            class="flex shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none"
            classList={{'rotate-180': selection.expanded()}}
          >
            <SIcon name="chevronDown" />
          </span>
        }
      >
        {props.icon}
      </Show>
    </button>
  )
  return (
    <span
      class="inline-flex min-w-0"
      classList={{'w-full': props.variant === 'field'}}
      style={{'--select-anchor': `--${id}`}}
    >
      <Show when={props.tooltip !== undefined} fallback={renderTrigger()}>
        <STooltip content={selection.expanded() ? undefined : props.tooltip}>
          {renderTrigger}
        </STooltip>
      </Show>
      <Show when={selection.expanded()}>
        <div
          aria-label={props.label}
          class="fixed m-0 max-h-[min(16rem,calc(100dvh-6rem))] min-w-[max(10rem,anchor-size(width))]
            max-w-[min(20rem,calc(100dvw-2rem))] overflow-y-auto overscroll-contain rounded-control
            border border-divider bg-canvas p-1 font-sans text-sm text-foreground shadow-panel
            [position-anchor:var(--select-anchor)] [top:calc(anchor(bottom)+6px)] [left:anchor(left)]
            [right:auto] [bottom:auto] [position-try-fallbacks:flip-block,flip-inline]"
          id={id}
          onBeforeToggle={handleDismiss}
          popover="auto"
          ref={setPopup}
          role="listbox"
        >
          <For each={props.options}>
            {(option, index) => (
              <SSelectOption
                label={selection.optionLabel(option)}
                selected={option === selection.value()}
                active={index() === selection.activeIndex()}
                id={`${id}-option-${index()}`}
                onSelect={() => selection.choose(option)}
              />
            )}
          </For>
        </div>
      </Show>
    </span>
  )
}
