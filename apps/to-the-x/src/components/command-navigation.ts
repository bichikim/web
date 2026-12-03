import type {Accessor} from 'solid-js'
import {menuIndex} from './menu-index'
interface CommandNavigationOptions {
  readonly element: Accessor<HTMLElement | undefined>
  readonly input: Accessor<HTMLInputElement | undefined>
  readonly current: Accessor<number>
  readonly enabled: Accessor<boolean>
  readonly onHighlight: (position: number) => void
}
export const commandNavigation = (options: CommandNavigationOptions) => (event: KeyboardEvent) => {
  if (event.isComposing || !options.enabled()) {
    return
  }
  const {target} = event
  const input = options.input()
  if (
    !(target instanceof HTMLElement) ||
    (target !== input && target.getAttribute('role') !== 'option')
  ) {
    return
  }
  const buttons = [
    ...(options.element()?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []),
  ]
  const current =
    target === input ? options.current() : buttons.findIndex((button) => button === target)
  const next = menuIndex(
    buttons.map((button) => button.getBoundingClientRect()),
    current,
    event.key,
  )
  if (next === null) {
    return
  }
  event.preventDefault()
  options.onHighlight(next)
  buttons[next]?.scrollIntoView({block: 'nearest'})
  if (target !== input) {
    buttons[next]?.focus({preventScroll: true})
  }
}
