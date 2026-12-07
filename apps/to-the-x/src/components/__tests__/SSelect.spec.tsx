/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {SSelect} from '../SSelect'
import {chooseSelect} from './select'
const OPTIONS = [
  {label: '단일성', value: 'single'},
  {disabled: true, label: '비활성', value: 'disabled'},
  {label: '가까운 쌍성', value: 'binary'},
  {label: '다중성', value: 'multiple'},
]
describe('SSelect', () => {
  it('should select through the shared menu, serialize form values and follow external updates', () => {
    const [value, setValue] = createSignal('single')
    const changed = vi.fn((value: string) => setValue(value))
    const {container} = render(() => (
      <form>
        <label>
          항성계 구성
          <SSelect
            aria-label="항성계 구성"
            name="composition"
            options={OPTIONS}
            value={value()}
            onChange={changed}
          />
        </label>
      </form>
    ))
    const select = screen.getByRole('combobox', {name: '항성계 구성'})
    chooseSelect(select, 'binary')
    expect(changed).toHaveBeenCalledExactlyOnceWith('binary')
    expect(select).toHaveTextContent('가까운 쌍성')
    expect(new FormData(container.querySelector('form')!).get('composition')).toBe('binary')
    expect(select).toHaveAttribute('aria-expanded', 'false')
    setValue('single')
    flush()
    expect(select).toHaveTextContent('단일성')
  })
  it('should skip disabled options, keep pending choices separate and dismiss on Escape or Tab', () => {
    const changed = vi.fn()
    render(() => <SSelect aria-label="대상" options={OPTIONS} value="single" onChange={changed} />)
    const trigger = screen.getByRole('combobox', {name: '대상'})
    trigger.focus()
    flush()
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    expect(trigger).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', {name: '가까운 쌍성'}).id,
    )
    expect(changed).not.toHaveBeenCalled()
    fireEvent.keyDown(trigger, {key: 'Escape'})
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
    fireEvent.keyDown(trigger, {key: 'End'})
    expect(fireEvent.keyDown(trigger, {key: 'Tab'})).toBe(true)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(changed).not.toHaveBeenCalled()
  })
  it('should remain usable without a change handler and react when its options are replaced', () => {
    const [options, setOptions] = createSignal(OPTIONS)
    render(() => <SSelect aria-label="대상" options={options()} />)
    const trigger = screen.getByRole('combobox', {name: '대상'})
    chooseSelect(trigger, 'binary')
    expect(trigger).toHaveTextContent('가까운 쌍성')
    setOptions([{label: '다중성', value: 'multiple'}])
    flush()
    expect(trigger).toHaveTextContent('다중성')
    setOptions([])
    flush()
    expect(trigger).toBeDisabled()
  })
  it('should find a typed label without committing it until Enter', () => {
    const changed = vi.fn()
    render(() => <SSelect aria-label="대상" options={OPTIONS} value="single" onChange={changed} />)
    const trigger = screen.getByRole('combobox', {name: '대상'})
    fireEvent.keyDown(trigger, {key: '다'})
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', {name: '다중성'}).id,
    )
    expect(changed).not.toHaveBeenCalled()
    fireEvent.keyDown(trigger, {key: 'Enter'})
    expect(changed).toHaveBeenCalledExactlyOnceWith('multiple')
    fireEvent.keyDown(trigger, {key: '가'})
    expect(trigger).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', {name: '가까운 쌍성'}).id,
    )
  })
  it('should forward disabled and invalid states and close if it becomes disabled', () => {
    const [disabled, setDisabled] = createSignal(false)
    const [invalid, setInvalid] = createSignal(true)
    render(() => (
      <SSelect
        aria-label="대상"
        options={OPTIONS}
        disabled={disabled()}
        aria-invalid={invalid() ? 'true' : 'false'}
        class={{'border-error': invalid()}}
      />
    ))
    const trigger = screen.getByRole('combobox', {name: '대상'})
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveClass('border-error')
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    setDisabled(true)
    flush()
    expect(trigger).toBeDisabled()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    setInvalid(false)
    flush()
    expect(trigger).not.toHaveClass('border-error')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
