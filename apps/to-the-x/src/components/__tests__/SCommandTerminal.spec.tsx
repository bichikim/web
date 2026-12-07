/** @vitest-environment jsdom */
import {dailyEnergyRange} from '../valid-command-number'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {type CommandField, type CommandOption, INITIAL_COMMAND} from '../command'
import {SCommandTerminal} from '../SCommandTerminal'

const fields: readonly CommandField[] = [
  {
    key: 'action',
    label: '명령',
    options: [
      {label: '모함 건조', value: 'mothership'},
      {label: '연구 시작·변경', value: 'research'},
    ],
  },
  {
    key: 'amount',
    label: '인원',
    options: [
      {label: '8', value: '8'},
      {label: '12', value: '12'},
    ],
  },
]
describe('SCommandTerminal', () => {
  it('should keep the command line editable and search another command while a number is pending', () => {
    const numeric: readonly CommandField[] = [
      fields[0],
      {key: 'amount', label: '인원', number: {max: 10, min: 1, step: 1}, options: []},
    ]
    const [values, setValues] = createSignal(INITIAL_COMMAND)
    const change = (key: keyof typeof INITIAL_COMMAND, value: string) =>
      setValues((previous) => ({...previous, [key]: value}))
    render(() => <SCommandTerminal fields={numeric} values={values()} onChange={change} />)
    const input = screen.getByRole('combobox', {name: '명령'})
    fireEvent.input(input, {target: {value: '모함'}})
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(screen.getByRole('textbox', {name: '인원'})).toBe(input)
    input.focus()
    flush()
    fireEvent.input(input, {target: {value: '4'}})
    expect(input).toHaveFocus()
    expect(input).toHaveValue('4')
    fireEvent.keyDown(input, {key: 'Enter'})
    fireEvent.click(screen.getByRole('button', {name: '4'}))
    fireEvent.input(input, {target: {value: '연구'}})
    expect(screen.getByRole('option', {name: '연구 시작·변경'})).toBeInTheDocument()
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(values().action).toBe('research')
    expect(values().amount).toBe('4')
  })
  it('should confirm numeric input only with Enter and leave Tab for focus navigation', () => {
    const numeric: readonly CommandField[] = [
      {key: 'amount', label: '인원', number: {max: 10, min: 1, step: 1}, options: []},
    ]
    const [values, setValues] = createSignal(INITIAL_COMMAND)
    const change = (key: keyof typeof INITIAL_COMMAND, value: string) =>
      setValues((previous) => ({...previous, [key]: value}))
    render(() => <SCommandTerminal fields={numeric} values={values()} onChange={change} />)
    const input = screen.getByRole('textbox', {name: '인원'})
    fireEvent.input(input, {target: {value: '3'}})
    expect(fireEvent.keyDown(input, {key: 'Tab', shiftKey: true})).toBe(true)
    expect(values().amount).toBe(INITIAL_COMMAND.amount)
    expect(screen.queryByRole('button', {name: '3'})).not.toBeInTheDocument()
    expect(screen.getByRole('group', {name: '인원 입력'})).toBeInTheDocument()
    expect(fireEvent.keyDown(input, {key: 'Tab'})).toBe(true)
    expect(values().amount).toBe(INITIAL_COMMAND.amount)
    expect(screen.queryByRole('button', {name: '3'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '인원 확정'})).not.toBeInTheDocument()
    expect(fireEvent.keyDown(input, {key: 'Enter'})).toBe(false)
    expect(values().amount).toBe('3')
    expect(screen.getByRole('button', {name: '3'})).toBeInTheDocument()
  })
  it('should enter and edit arbitrary quantities within numeric bounds without preset choices', () => {
    const numeric: readonly CommandField[] = [
      {key: 'amount', label: '인원', number: {max: 9, min: 1, step: 1}, options: []},
    ]
    const [values, setValues] = createSignal(INITIAL_COMMAND)
    const change = (key: keyof typeof INITIAL_COMMAND, value: string) =>
      setValues((previous) => ({...previous, [key]: value}))
    render(() => <SCommandTerminal fields={numeric} values={values()} onChange={change} />)
    const input = screen.getByRole('textbox', {name: '인원'})
    expect(screen.getByText('1–9')).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.input(input, {target: {value: '7'}})
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(values().amount).toBe('7')
    expect(screen.getByRole('button', {name: '7'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '7'}))
    const editing = screen.getByRole('textbox', {name: '인원'})
    expect(editing).toHaveValue('7')
    expect(screen.queryByRole('button', {name: '7'})).not.toBeInTheDocument()
    fireEvent.input(editing, {target: {value: '10'}})
    fireEvent.keyDown(editing, {key: 'Enter'})
    expect(values().amount).toBe('7')
    fireEvent.keyDown(editing, {key: 'Escape'})
    expect(screen.getByRole('button', {name: '7'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '7'}))
    fireEvent.input(screen.getByRole('textbox', {name: '인원'}), {target: {value: '3'}})
    fireEvent.keyDown(screen.getByRole('textbox', {name: '인원'}), {key: 'Enter'})
    expect(values().amount).toBe('3')
    expect(screen.queryByRole('button', {name: '7'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '3'})).toBeInTheDocument()
  })
  it('should step within bounds and use the maximum through the same input', () => {
    const numeric: readonly CommandField[] = [
      {
        key: 'allocation',
        label: '일별 투입 에너지',
        number: dailyEnergyRange(1, 30),
        options: [],
      },
    ]
    const change = vi.fn()
    render(() => <SCommandTerminal fields={numeric} values={INITIAL_COMMAND} onChange={change} />)
    const input = screen.getByRole<HTMLInputElement>('textbox', {name: '일별 투입 에너지'})
    const maximum = screen.getByRole('button', {name: '최대'})
    input.focus()
    flush()
    fireEvent.input(input, {target: {value: '0.067'}})
    fireEvent.keyDown(input, {key: 'ArrowDown'})
    fireEvent.keyDown(input, {key: 'ArrowDown'})
    expect(input).toHaveValue('0.033')
    fireEvent.keyDown(input, {key: 'ArrowUp'})
    expect(input).toHaveValue('0.067')
    input.setSelectionRange(0, 0)
    expect(fireEvent.keyDown(input, {key: 'ArrowRight'})).toBe(true)
    input.setSelectionRange(input.value.length, input.value.length)
    fireEvent.keyDown(input, {key: 'ArrowRight'})
    expect(maximum).toHaveFocus()
    fireEvent.keyDown(maximum, {key: 'ArrowLeft'})
    expect(input).toHaveFocus()
    fireEvent.click(maximum)
    expect(input).toHaveFocus()
    expect(input).toHaveValue('1')
    expect(change).not.toHaveBeenCalled()
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(change).toHaveBeenCalledWith('allocation', '1')
  })
  it('should disable the maximum when no valid number is available', () => {
    const numeric: readonly CommandField[] = [
      {key: 'amount', label: '인원', number: {max: 0, min: 1, step: 1}, options: []},
    ]
    render(() => <SCommandTerminal fields={numeric} values={INITIAL_COMMAND} onChange={vi.fn()} />)
    expect(screen.getByRole('button', {name: '최대'})).toBeDisabled()
  })
  it('should insert and replace clicked target blocks while retaining the command and unfinished input', () => {
    const [selection, setSelection] = createSignal<CommandOption>()
    const [revision, setRevision] = createSignal(0)
    const onChange = vi.fn()
    render(() => (
      <>
        <button type="button" onClick={() => setSelection({label: '아르카', value: 'planet-a'})}>
          거점
        </button>
        <SCommandTerminal
          fields={fields}
          values={INITIAL_COMMAND}
          selection={selection()}
          selectionRevision={revision()}
          onChange={onChange}
        />
      </>
    ))
    expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('')
    expect(screen.queryByRole('button', {name: '모함 건조'})).not.toBeInTheDocument()
    const tab = screen.getByRole('button', {name: '거점'})
    tab.focus()
    flush()
    fireEvent.click(tab)
    expect(screen.getByRole('button', {name: '아르카'})).toBeInTheDocument()
    expect(tab).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    screen.getByRole('combobox', {name: '명령'}).focus()
    flush()
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.input(screen.getByRole('combobox', {name: '명령'}), {target: {value: '연구'}})
    setSelection({label: '리라', value: 'system-b'})
    flush()
    expect(screen.queryByRole('button', {name: '아르카'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '리라'})).toBeInTheDocument()
    expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('연구')
    fireEvent.keyDown(screen.getByRole('combobox', {name: '명령'}), {key: 'Enter'})
    expect(screen.getByRole('button', {name: '연구 시작·변경'})).toBeInTheDocument()
    setSelection({label: '베가', value: 'system-c'})
    flush()
    expect(screen.getByRole('button', {name: '베가'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '베가 삭제'}))
    expect(screen.queryByRole('button', {name: '베가'})).not.toBeInTheDocument()
    setRevision(1)
    flush()
    expect(screen.getByRole('button', {name: '베가'})).toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith('target', 'system-c')
  })
  it('should accept completions only with Enter without treating Tab or IME confirmation as a command', () => {
    const onChange = vi.fn()
    render(() => <SCommandTerminal fields={fields} values={INITIAL_COMMAND} onChange={onChange} />)
    const input = screen.getByRole('combobox', {name: '명령'})
    fireEvent.input(input, {target: {value: '연구'}})
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(fireEvent.keyDown(screen.getByRole('option'), {key: ' '})).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(input, {isComposing: true, key: 'Enter'})
    expect(onChange).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(input, {key: 'Tab'})).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(onChange).toHaveBeenCalledWith('action', 'research')
    expect(screen.getByRole('combobox', {name: '인원'})).toHaveValue('')
    for (const [index, option] of screen.getAllByRole('option').entries()) {
      Object.defineProperty(option, 'getBoundingClientRect', {
        value: () => ({left: index * 100, top: 0, width: 100}),
      })
      Object.defineProperty(option, 'scrollIntoView', {value: vi.fn()})
    }
    fireEvent.keyDown(screen.getByRole('combobox', {name: '인원'}), {key: 'ArrowRight'})
    fireEvent.keyDown(screen.getByRole('combobox', {name: '인원'}), {key: 'Enter'})
    expect(onChange).toHaveBeenLastCalledWith('amount', '12')
  })
  it('should reopen a clicked block for replacement and remove a block with Backspace', () => {
    const [values, setValues] = createSignal(INITIAL_COMMAND)
    const handleChange = (key: keyof typeof INITIAL_COMMAND, value: string) =>
      setValues((previous) => ({...previous, [key]: value}))
    render(() => <SCommandTerminal fields={fields} values={values()} onChange={handleChange} />)
    fireEvent.focus(screen.getByRole('combobox', {name: '명령'}))
    flush()
    fireEvent.click(screen.getByRole('option', {name: '연구 시작·변경'}))
    fireEvent.click(screen.getByRole('button', {name: '연구 시작·변경'}))
    fireEvent.click(screen.getByRole('option', {name: '모함 건조'}))
    expect(values().action).toBe('mothership')
    expect(screen.queryByRole('button', {name: '연구 시작·변경'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '모함 건조'})).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('combobox', {name: '인원'}), {key: 'Backspace'})
    expect(screen.queryByRole('button', {name: '모함 건조'})).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('')
  })
})

describe('mothership map selection', () => {
  it('should keep the map clear for a second click and reopen completions when typing', () => {
    const [selection, setSelection] = createSignal<CommandOption>()
    render(() => (
      <SCommandTerminal
        fields={fields}
        values={INITIAL_COMMAND}
        onChange={vi.fn()}
        selection={selection()}
      />
    ))
    setSelection({group: '모함', label: '모함 아크', value: 'mothership'})
    flush()
    expect(screen.getByRole('button', {name: '모함 아크'})).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.input(screen.getByRole('combobox', {name: '명령'}), {target: {value: '연구'}})
    expect(screen.getByRole('option', {name: '연구 시작·변경'})).toBeInTheDocument()
  })
})
