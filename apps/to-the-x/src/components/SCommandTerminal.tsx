import {SCommandToken} from './SCommandToken'
import {createMemo, createSignal, createUniqueId, For, onSettled, Show, untrack} from 'solid-js'
import type {CommandField, CommandOption, CommandValues} from './command'
import type {CommandTargetSelection} from './command-selection'
import {SCommandNumber} from './SCommandNumber'
import {SCommandChoices} from './SCommandChoices'
import {commandNavigation} from './command-navigation'
import type {CommandSuggestion} from './command-suggestions'
import {type CommandInputFieldsAfterChange, useCommandInput} from './use-command-input'
export interface SCommandTerminalProps {
  readonly fields: readonly CommandField[]
  readonly fieldsAfterChange?: CommandInputFieldsAfterChange
  readonly values: CommandValues
  readonly onChange: (key: keyof CommandValues, value: string) => void
  readonly selection?: CommandTargetSelection
  readonly selectionRevision?: number
  readonly targets?: () => readonly CommandOption[]
  readonly onReadyChange?: (ready: boolean) => void
}
const focusMaximum = (
  event: KeyboardEvent & {currentTarget: HTMLInputElement},
  id: string,
): boolean => {
  const {selectionStart, selectionEnd, value, ownerDocument} = event.currentTarget
  if (
    event.key !== 'ArrowRight' ||
    event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    selectionStart !== value.length ||
    selectionEnd !== value.length
  ) {
    return false
  }
  const button = ownerDocument.getElementById(`${id}-maximum`)
  if (!(button instanceof HTMLButtonElement) || button.disabled) {
    return false
  }
  event.preventDefault()
  button.focus({preventScroll: true})
  return true
}
const navigateNumber = (
  event: KeyboardEvent & {currentTarget: HTMLInputElement},
  id: string,
  step: (direction: number) => void,
): boolean => {
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    step(event.key === 'ArrowUp' ? 1 : -1)
    return true
  }
  return focusMaximum(event, id)
}
const inputPopupAttributes = (id: string, command: ReturnType<typeof useCommandInput>) =>
  command.field()?.number === undefined
    ? {
        'aria-activedescendant':
          command.opened() && command.candidates().length > 0
            ? `${id}-${command.current()}`
            : undefined,
        'aria-autocomplete': 'list' as const,
        'aria-controls': command.opened() ? id : undefined,
        'aria-expanded': command.opened() ? ('true' as const) : ('false' as const),
        role: 'combobox' as const,
      }
    : {
        'aria-describedby': command.opened() ? id : undefined,
        inputmode:
          command.field()?.number?.unit === 'daily' ? ('decimal' as const) : ('numeric' as const),
      }
const closeOnFocusLeave = (
  event: FocusEvent & {currentTarget: HTMLDivElement},
  hide: () => void,
) => {
  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
    hide()
  }
}
export const SCommandTerminal = (props: SCommandTerminalProps) => {
  const id = createUniqueId()
  const [input, setInput] = createSignal<HTMLInputElement>()
  const [element, setElement] = createSignal<HTMLDivElement>()
  const command = useCommandInput({
    fields: () => props.fields,
    fieldsAfterChange: (key, value) => props.fieldsAfterChange?.(key, value) ?? props.fields,
    onChange: (key, value) => props.onChange(key, value),
    onReadyChange: (ready) => props.onReadyChange?.(ready),
    selection: () => props.selection,
    selectionRevision: () => props.selectionRevision,
    targets: () => props.targets?.() ?? [],
    values: () => props.values,
  })
  const numeric = createMemo(() => command.field()?.number)
  const visibleBlocks = createMemo(() =>
    command.blocks().filter((block) => numeric() === undefined || command.editing() !== block.key),
  )
  onSettled(() => {
    if (untrack(numeric) !== undefined) {
      command.open()
    }
  })
  const handleInputKeyDown = (event: KeyboardEvent & {currentTarget: HTMLInputElement}) => {
    if (
      !event.isComposing &&
      numeric() !== undefined &&
      navigateNumber(event, id, command.stepNumber)
    ) {
      return
    }
    command.keyDown(event)
  }
  const handleMaximumKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft' || event.key === 'Escape') {
      event.preventDefault()
      input()?.focus({preventScroll: true})
      if (event.key === 'Escape') {
        command.keyDown(event)
      }
    }
  }
  const fillMaximum = (value: string) => {
    command.edit(value)
    input()?.focus({preventScroll: true})
  }
  const complete = (option: CommandSuggestion) => {
    command.complete(option)
    input()?.focus({preventScroll: true})
  }
  const editBlock = (key: keyof CommandValues) => {
    command.editBlock(key)
    input()?.focus({preventScroll: true})
  }
  const removeBlock = (key: keyof CommandValues) => {
    command.removeBlock(key)
    input()?.focus({preventScroll: true})
  }
  const handleNavigation = commandNavigation({
    current: command.current,
    element,
    enabled: () => command.opened() && numeric() === undefined,
    input,
    onHighlight: command.highlight,
  })
  return (
    <div
      ref={setElement}
      class="min-w-0 flex-1 font-mono text-xs sm:relative"
      onFocusOut={(event) => closeOnFocusLeave(event, command.hide)}
      onKeyDown={handleNavigation}
    >
      <div class="flex min-h-11 items-center gap-1 sm:min-h-8 sm:flex-wrap">
        <span aria-hidden="true" class="shrink-0 text-signal">
          ❯
        </span>
        <div
          class={[
            'flex min-w-0 shrink items-center gap-1 overflow-x-auto overscroll-x-contain',
            '[scrollbar-width:none] [&>.s-command-block]:shrink-0 sm:contents',
          ].join(' ')}
        >
          <For each={visibleBlocks()}>
            {(block) => (
              <SCommandToken
                block={block}
                editing={command.editing() === block.key}
                onEdit={() => editBlock(block.key)}
                onRemove={() => removeBlock(block.key)}
              />
            )}
          </For>
        </div>
        <input
          ref={setInput}
          class="s-command-input min-w-10 basis-0 sm:min-w-20 sm:basis-auto"
          type="text"
          {...inputPopupAttributes(id, command)}
          aria-label={command.field()?.label ?? '명령'}
          value={command.text()}
          onInput={(event) => command.edit(event.currentTarget.value)}
          onKeyDown={handleInputKeyDown}
          onFocus={command.open}
          onClick={command.open}
        />
      </div>
      <Show when={command.opened()}>
        <Show
          when={numeric()}
          fallback={
            <SCommandChoices
              id={id}
              label={command.field()?.label ?? '명령'}
              options={command.candidates()}
              current={command.current()}
              onSelect={complete}
            />
          }
        >
          {(range) => (
            <SCommandNumber
              detail={command.field()?.detail}
              id={id}
              label={command.field()?.label}
              range={range()}
              onFill={fillMaximum}
              onReturn={handleMaximumKeyDown}
            />
          )}
        </Show>
      </Show>
    </div>
  )
}
