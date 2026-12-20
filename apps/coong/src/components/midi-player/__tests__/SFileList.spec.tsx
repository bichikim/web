/** @vitest-environment jsdom */

import {render, screen} from '@solidjs/testing-library'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {SFileList} from '../SFileList'
import type {MusicInfo} from '../SFileItem'

const makeList = (count: number): MusicInfo[] =>
  Array.from({length: count}, (_, index) => ({
    ext: 'midi',
    id: `song-${index}`,
    name: `Song ${index}`,
    totalDuration: 10,
  }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SFileList scroll indicators', () => {
  it('should refresh overflow indicators when the viewport grows without scrolling', () => {
    let notify: (() => void) | undefined
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const list = makeList(8)
    let clientHeight = 80

    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
      function readScrollHeight(this: HTMLElement) {
        return this.getAttribute('role') === 'list' ? 320 : 0
      },
    )
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
      function readClientHeight(this: HTMLElement) {
        return this.getAttribute('role') === 'list' ? clientHeight : 0
      },
    )
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockReturnValue(0)

    render(() => <SFileList list={list} data-testid="file-list-root" />)

    const root = screen.getByTestId('file-list-root')
    const listElement = screen.getByRole('list')

    expect(listElement).toBeTruthy()
    expect(root.className).toContain('py-3')

    clientHeight = 400
    notify?.()

    expect(root.className).not.toContain('py-3')
  })
})
