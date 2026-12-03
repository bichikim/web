import {fireEvent, within} from '@solidjs/testing-library'
import {beforeEach} from 'vitest'
// jsdom has no top layer; simulate only the platform toggle boundary.
beforeEach(() => {
  for (const [method, newState] of [
    ['showPopover', 'open'],
    ['hidePopover', 'closed'],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, method, {
      configurable: true,
      value: function toggle(this: HTMLElement) {
        this.dispatchEvent(Object.assign(new Event('beforetoggle'), {newState}))
      },
    })
  }
})
export const chooseSelect = (trigger: HTMLElement, value: string) => {
  fireEvent.keyDown(trigger, {key: 'ArrowDown'})
  const menu = document.getElementById(trigger.getAttribute('aria-controls')!)!
  const option = within(menu)
    .getAllByRole('option')
    .find((option) => (option as HTMLButtonElement).value === value)
  if (option === undefined) {
    throw new Error(`No selectable option for ${value}`)
  }
  fireEvent.click(option)
}
