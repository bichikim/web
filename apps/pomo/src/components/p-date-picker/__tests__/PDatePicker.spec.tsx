/** @vitest-environment jsdom */
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {expect, it, vi} from 'vitest'
import {PDatePicker} from '../PDatePicker'
it('should select a bounded date with a custom calendar and return focus', async () => {
  const onChange = vi.fn()
  const view = render(() => (
    <PDatePicker
      label="입대일"
      value="2026-02-17"
      min="2026-02-15"
      max="2026-02-28"
      onChange={onChange}
    />
  ))
  const trigger = within(view.container).getByRole('button', {name: '입대일: 2026-02-17'})

  expect(trigger).toBeVisible()
  expect(trigger).toHaveAccessibleName('입대일: 2026-02-17')
  fireEvent.click(trigger)
  expect(view.container.querySelector('input[type=date]')).toBeNull()
  const getDateButton = (date: string) => {
    const button = within(view.container).getByRole('button', {name: date})

    expect(button).toBeVisible()
    expect(button).toHaveAccessibleName(date)
    expect(button).toHaveAttribute('aria-label', date)
    return button
  }
  expect(getDateButton('2026-02-14')).toBeDisabled()
  fireEvent.click(getDateButton('2026-02-18'))
  expect(onChange).toHaveBeenCalledWith('2026-02-18')
  expect(screen.queryByRole('button', {name: '2026-02-18'})).not.toBeInTheDocument()
  expect(trigger).toBeInTheDocument()
  expect(trigger).toHaveFocus()
})
it.each([
  {date: '2024-02-28', key: 'ArrowLeft'},
  {date: '2024-03-01', key: 'ArrowRight'},
  {date: '2024-02-22', key: 'ArrowUp'},
  {date: '2024-03-07', key: 'ArrowDown'},
])('should follow external changes and navigate with $key', ({date, key}) => {
  const [value, setValue] = createSignal('2024-02-29')
  render(() => <PDatePicker label="날짜" value={value()} onChange={setValue} />)
  fireEvent.click(screen.getByRole('button', {name: '날짜: 2024-02-29'}))
  fireEvent.keyDown(screen.getByRole('button', {name: '2024-02-29'}), {key})
  expect(screen.getByRole('button', {name: date})).toHaveFocus()
  fireEvent.click(screen.getByRole('button', {name: date}))
  expect(value()).toBe(date)
  setValue('2025-01-01')
  expect(screen.getByRole('button', {name: '날짜: 2025-01-01'})).toBeVisible()
})
it('should close the calendar from a month navigation button without bubbling Escape', () => {
  const escaped = vi.fn()
  render(() => (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          escaped()
        }
      }}
    >
      <PDatePicker label="날짜" value="2026-09-09" />
    </div>
  ))
  const trigger = screen.getByRole('button', {name: '날짜: 2026-09-09'})
  fireEvent.click(trigger)
  const previous = screen.getByRole('button', {name: '이전 달'})
  previous.focus()
  fireEvent.keyDown(previous, {key: 'Escape'})
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(trigger).toHaveFocus()
  expect(escaped).not.toHaveBeenCalled()
})

it('should preserve every date button while moving focus within the same month', () => {
  const view = render(() => <PDatePicker label="날짜" value="2026-10-15" />)
  fireEvent.click(screen.getByRole('button', {name: '날짜: 2026-10-15'}))
  const getDateButtons = () =>
    Array.from(view.container.querySelectorAll<HTMLButtonElement>('button[data-date^="2026-10-"]'))
  const buttons = getDateButtons()
  expect(buttons).toHaveLength(31)
  buttons.forEach((button) => {
    expect(button.tagName).toBe('BUTTON')
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveAttribute('aria-label', button.dataset.date)
  })
  expect(buttons[0]).toBeVisible()
  expect(buttons[0]).toHaveAccessibleName('2026-10-01')
  fireEvent.keyDown(screen.getByRole('button', {name: '2026-10-15'}), {key: 'ArrowRight'})
  const currentButtons = getDateButtons()
  expect(currentButtons).toHaveLength(31)
  currentButtons.forEach((button, index) => {
    expect(button).toBe(buttons[index])
    expect(button).toHaveAttribute('aria-label', button.dataset.date)
  })
  expect(screen.getByRole('button', {name: '2026-10-16'})).toHaveFocus()
  expect(screen.getByRole('button', {name: '2026-10-16'})).toHaveAttribute('tabindex', '0')
  expect(screen.getByRole('button', {name: '2026-10-15'})).toHaveAttribute('tabindex', '-1')
})

it('should move the open calendar to a new controlled value', () => {
  const [value, setValue] = createSignal('2026-02-17')
  render(() => <PDatePicker label="날짜" value={value()} />)
  fireEvent.click(screen.getByRole('button', {name: '날짜: 2026-02-17'}))

  setValue('2026-07-07')

  expect(screen.queryByRole('button', {name: '2026-02-17'})).not.toBeInTheDocument()
  expect(screen.getByRole('button', {name: '2026-07-07'})).toHaveAttribute('tabindex', '0')
})
