import {type Accessor, createEffect, createMemo, createSignal, on} from 'solid-js'

interface UseSelectProps<Value extends string> {
  readonly options: Accessor<readonly Value[]>
  readonly optionLabel?: (value: Value) => string
  readonly value: Accessor<Value | undefined>
  readonly onChange: (value: Value) => void
}

export const useSelect = <Value extends string>(props: UseSelectProps<Value>) => {
  const [expanded, setExpanded] = createSignal(false)
  const [activeIndex, setActiveIndex] = createSignal(0)
  const [chosen, setChosen] = createSignal<Value | null>(null)
  const optionLabel = (option: Value): string => props.optionLabel?.(option) ?? option
  const value = createMemo(() => {
    const external = props.value()
    if (external !== undefined) {
      return external
    }
    const options = props.options()
    const selected = chosen()
    return selected !== null && options.includes(selected) ? selected : options[0]
  })
  const selectedIndex = createMemo(() => {
    const current = value()
    return current === undefined ? 0 : Math.max(0, props.options().indexOf(current))
  })
  const dismiss = (): void => {
    setExpanded(false)
  }
  createEffect(
    on(
      () => props.options().length,
      (count) => {
        if (count === 0) {
          dismiss()
          return
        }
        setActiveIndex((index) => (index >= 0 && index < count ? index : selectedIndex()))
      },
    ),
  )
  const show = (): void => {
    if (props.options().length > 0 && !expanded()) {
      setActiveIndex(selectedIndex())
      setExpanded(true)
    }
  }
  const toggle = (): void => {
    if (expanded()) {
      dismiss()
    } else {
      show()
    }
  }
  const choose = (value: Value): void => {
    dismiss()
    setChosen(() => value)
    props.onChange(value)
  }
  const move = (direction: -1 | 1): void => {
    if (!expanded()) {
      show()
      return
    }
    const count = props.options().length
    if (count > 0) {
      setActiveIndex((activeIndex() + direction + count) % count)
    }
  }
  const find = (key: string): boolean => {
    const options = props.options()
    const start = expanded() ? activeIndex() + 1 : selectedIndex() + 1
    const query = key.toLocaleLowerCase()
    const indices = options.map((_, index) => (start + index) % options.length)
    const index = indices.find((entry) =>
      optionLabel(options[entry]).toLocaleLowerCase().startsWith(query),
    )
    if (index === undefined) {
      return false
    }
    show()
    setActiveIndex(index)
    return true
  }
  const keyboard = (event: KeyboardEvent): boolean => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) {
      return false
    }
    switch (event.key) {
      case 'ArrowDown':
        move(1)
        return true
      case 'ArrowUp':
        move(-1)
        return true
      case 'Home':
        show()
        setActiveIndex(0)
        return true
      case 'End':
        show()
        setActiveIndex(props.options().length - 1)
        return true
      case 'Enter':
      case ' ':
        if (!expanded()) {
          return false
        }
        const value = props.options()[activeIndex()]
        if (value !== undefined) {
          choose(value)
        }
        return true
      case 'Escape':
        if (!expanded()) {
          return false
        }
        dismiss()
        return true
      case 'Tab':
        dismiss()
        return false
      default:
        return event.key.length === 1 && find(event.key)
    }
  }
  return {activeIndex, choose, dismiss, expanded, keyboard, optionLabel, toggle, value}
}
