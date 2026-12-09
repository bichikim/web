/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {SMothershipSelect} from '../SMothershipSelect'
const OPTIONS = [
  {id: 'one', name: '모함 아크'},
  {id: 'two', name: '모함 아크 2'},
  {id: 'three', name: '모함 아크 3'},
]
// jsdom lacks native top-layer popovers; simulate only the platform toggle boundary.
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
describe('SMothershipSelect', () => {
  it('should open at the current ship and select a different ship with arrows and Enter', () => {
    const [selected, setSelected] = createSignal('one')
    const choose = vi.fn((id: string) => setSelected(id))
    render(() => <SMothershipSelect options={OPTIONS} selected={selected()} onChange={choose} />)
    const trigger = screen.getByRole('combobox', {name: '모함'})
    trigger.focus()
    expect(trigger).toHaveTextContent('모함 아크')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    expect(screen.getByRole('option', {name: '모함 아크', selected: true})).toBeInTheDocument()
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    expect(trigger).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', {name: '모함 아크 2'}).id,
    )
    fireEvent.keyDown(trigger, {key: 'Enter'})
    expect(choose).toHaveBeenCalledExactlyOnceWith('two')
    expect(trigger).toHaveTextContent('모함 아크 2')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })
  it('should dismiss without changing selection on Escape or Tab and retain natural Tab navigation', () => {
    const choose = vi.fn()
    render(() => <SMothershipSelect options={OPTIONS} selected="two" onChange={choose} />)
    const trigger = screen.getByRole('combobox', {name: '모함'})
    fireEvent.keyDown(trigger, {key: 'End'})
    expect(trigger).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', {name: '모함 아크 3'}).id,
    )
    fireEvent.keyDown(trigger, {key: 'Escape'})
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(trigger, {key: 'ArrowUp'})
    expect(fireEvent.keyDown(trigger, {key: 'Tab'})).toBe(true)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(choose).not.toHaveBeenCalled()
  })
  it('should select a clicked option and close the floating list', () => {
    const choose = vi.fn()
    render(() => <SMothershipSelect options={OPTIONS} selected="one" onChange={choose} />)
    const trigger = screen.getByRole('combobox', {name: '모함'})
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    fireEvent.click(screen.getByRole('option', {name: '모함 아크 3'}))
    expect(choose).toHaveBeenCalledExactlyOnceWith('three')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })
  it('should disable selection when no ships or change handler are available', () => {
    render(() => <SMothershipSelect options={[]} />)
    expect(screen.getByRole('combobox', {name: '모함'})).toBeDisabled()
  })
})
