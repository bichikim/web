/** @vitest-environment jsdom */
import {chooseSelect} from './select'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {SCommandSelect} from '../SCommandSelect'
const options = Array.from({length: 65536}, (_, index) => ({
  label: `별 ${index}`,
  value: `s-${index}`,
}))
describe('SCommandSelect', () => {
  it('should search a large catalogue and follow external selection without pagination', () => {
    const [value, setValue] = createSignal('s-65535')
    render(() => (
      <SCommandSelect label="대상" options={options} value={value()} onChange={setValue} />
    ))
    const select = screen.getByRole('combobox', {name: '대상'})
    expect(select).toHaveValue('s-65535')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    fireEvent.input(screen.getByRole('searchbox', {name: '대상 검색'}), {
      target: {value: '별 42312'},
    })
    fireEvent.keyDown(select, {key: 'ArrowDown'})
    expect(screen.getByRole('option', {name: '별 42312'})).toBeInTheDocument()
    chooseSelect(select, 's-42312')
    expect(value()).toBe('s-42312')
    setValue('s-2')
    flush()
    expect(select).toHaveValue('s-2')
  })
})
