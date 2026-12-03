/** @vitest-environment jsdom */
import {cleanup, fireEvent, render, screen} from '@solidjs/testing-library'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {SFilePicker} from '../SFilePicker'

const originalPopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover')
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')

describe('SFilePicker', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      value: vi.fn(),
    })
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    })
  })
  afterEach(() => {
    cleanup()
    for (const [name, descriptor] of [
      ['showPopover', originalPopover],
      ['scrollIntoView', originalScroll],
    ] as const) {
      if (descriptor === undefined) {
        Reflect.deleteProperty(HTMLElement.prototype, name)
      } else {
        Object.defineProperty(HTMLElement.prototype, name, descriptor)
      }
    }
  })

  it('should dismiss the result popup on an outside pointer press without discarding the query', () => {
    render(() => (
      <SFilePicker
        onOpen={vi.fn()}
        onFind={vi.fn()}
        searchable
        files={['src/editor.tsx']}
        actions={<button type="button">파일 트리</button>}
      />
    ))
    const input = screen.getByRole('combobox', {name: '파일 경로 또는 검색어'})
    fireEvent.input(input, {target: {value: 'editor'}})
    expect(input.getAttribute('aria-expanded')).toBe('true')
    fireEvent.pointerDown(screen.getByRole('button', {name: '파일 트리'}))
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect((input as HTMLInputElement).value).toBe('editor')
  })

  it('should keep the result and active option when clicking inside the search input', () => {
    const onFind = vi.fn()
    render(() => (
      <SFilePicker onOpen={vi.fn()} onFind={onFind} searchable files={['src/editor.tsx']} />
    ))
    const input = screen.getByRole('combobox', {name: '파일 경로 또는 검색어'})
    fireEvent.input(input, {target: {value: 'editor'}})
    fireEvent.keyDown(input, {key: 'ArrowDown'})
    fireEvent.pointerDown(input)
    fireEvent.click(input)
    expect(screen.getByRole('option').getAttribute('aria-selected')).toBe('true')
    expect(onFind).toHaveBeenCalledExactlyOnceWith('editor')
  })

  it('should keep keyboard selection and consume Escape within the result popup', () => {
    const onOpen = vi.fn()
    const outside = vi.fn()
    render(() => (
      <div onKeyDown={outside}>
        <SFilePicker onOpen={onOpen} onFind={vi.fn()} searchable files={['src/editor.tsx']} />
      </div>
    ))
    const input = screen.getByRole('combobox', {name: '파일 경로 또는 검색어'})
    fireEvent.input(input, {target: {value: 'editor'}})
    fireEvent.keyDown(input, {key: 'ArrowDown'})
    expect(screen.getByRole('option').getAttribute('aria-selected')).toBe('true')
    outside.mockClear()
    fireEvent.keyDown(input, {key: 'Escape'})
    expect(outside).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.keyDown(input, {key: 'ArrowDown'})
    fireEvent.submit(input.closest('form')!)
    expect(onOpen).toHaveBeenCalledWith(
      {column: 1, line: 1, path: 'src/editor.tsx'},
      {restoreView: true},
    )
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
