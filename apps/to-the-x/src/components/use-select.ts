import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  untrack,
} from 'solid-js'
import type {SelectOption} from './select-types'
import {findSelectMatch} from './find-select-match'
const TYPEAHEAD_WINDOW = 700
interface SelectOptions<Value extends string> {
  /** Current options in display order. */
  readonly items: Accessor<readonly SelectOption<Value>[]>
  /** External selection; undefined uses the hook's local selection. */
  readonly value: Accessor<Value | undefined>
  /** Whether interaction is unavailable. */
  readonly disabled: Accessor<boolean>
  /** Mounted trigger owned by the component. */
  readonly trigger: Accessor<HTMLButtonElement | null>
  /** Mounted native popover owned by the component. */
  readonly menu: Accessor<HTMLDivElement | null>
  /** Called after a different enabled value is committed. */
  readonly onChange: (value: Value) => void
}
export const useSelect = <Value extends string>(options: SelectOptions<Value>) => {
  const id = `select-${createUniqueId()}`
  const [opened, setOpened] = createSignal(false)
  const [active, setActive] = createSignal(0)
  const [local, setLocal] = createSignal<Value | null>(null)
  const enabled = createMemo(() =>
    options.items().flatMap((option, index) => (option.disabled ? [] : [index])),
  )
  const disabled = () => options.disabled() || enabled().length === 0
  const selectedIndex = createMemo(() => {
    const external = options.value()
    const index = options.items().findIndex((option) => option.value === (external ?? local()))
    return index >= 0 || external !== undefined ? index : (enabled()[0] ?? -1)
  })
  const selected = () => options.items()[selectedIndex()]
  const current = () => (enabled().includes(active()) ? active() : (enabled()[0] ?? -1))
  const optionId = (index: number) => `${id}-${index}`
  const highlight = (index: number) => {
    if (enabled().includes(index)) {
      setActive(index)
      document.getElementById(optionId(index))?.scrollIntoView?.({block: 'nearest'})
    }
  }
  const close = () => {
    if (opened()) {
      options.menu()?.hidePopover()
    }
  }
  const choose = (index: number) => {
    const option = options.items()[index]
    if (disabled() || option === undefined || option.disabled) {
      return
    }
    const changed = selected()?.value !== option.value
    setLocal(() => option.value)
    close()
    if (changed) {
      options.onChange(option.value)
    }
    options.trigger()?.focus({preventScroll: true})
  }
  const open = (index: number) => {
    options.menu()?.showPopover()
    highlight(enabled().includes(index) ? index : (enabled()[0] ?? -1))
  }
  const move = (direction: number) => {
    const next =
      direction > 0
        ? enabled().find((index) => index > current())
        : enabled().findLast((index) => index < current())
    highlight(next ?? current())
  }
  let prefix = ''
  let lastInput = 0
  const search = (event: KeyboardEvent) => {
    if (
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing
    ) {
      return
    }
    prefix = event.timeStamp - lastInput < TYPEAHEAD_WINDOW ? prefix + event.key : event.key
    lastInput = event.timeStamp
    const match = findSelectMatch(options.items(), current(), prefix)
    if (match !== undefined) {
      event.preventDefault()
      event.stopPropagation()
      if (!opened()) {
        open(match)
      }
      highlight(match)
    }
  }
  const handleKeyDown = (event: KeyboardEvent) => {
    if (disabled()) {
      return
    }
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        event.stopPropagation()
        if (opened()) {
          move(event.key === 'ArrowDown' ? 1 : -1)
        } else {
          open(selectedIndex())
        }
        return
      case 'Home':
      case 'End':
        event.preventDefault()
        event.stopPropagation()
        open(event.key === 'Home' ? enabled()[0] : enabled().at(-1)!)
        return
      case 'Enter':
      case ' ':
        event.preventDefault()
        event.stopPropagation()
        if (opened()) {
          choose(current())
        } else {
          open(selectedIndex())
        }
        return
      case 'Escape':
        if (opened()) {
          event.preventDefault()
          event.stopPropagation()
          close()
          options.trigger()?.focus({preventScroll: true})
        }
        return
      case 'Tab':
        close()
        return
      default:
        search(event)
    }
  }
  createEffect(disabled, (unavailable) => {
    if (unavailable) {
      // Disabling closes the current native popover.
      untrack(close)
    }
  })
  return {
    choose,
    current,
    disabled,
    handleClick: () => setActive(selectedIndex()),
    handleKeyDown,
    handleToggle: (event: ToggleEvent) => {
      prefix = event.newState === 'closed' ? '' : prefix
      setOpened(event.newState === 'open')
    },
    highlight,
    id,
    opened,
    optionId,
    selected,
    selectedIndex,
  }
}
