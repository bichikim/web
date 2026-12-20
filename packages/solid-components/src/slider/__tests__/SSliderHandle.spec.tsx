/** @vitest-environment jsdom */

import {fireEvent, render} from '@solidjs/testing-library'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {SSliderBar} from '../SSliderBar'
import {SSliderHandle} from '../SSliderHandle'
import {SSliderRoot} from '../SSliderRoot'

afterEach(() => vi.unstubAllGlobals())

describe('SSliderHandle bug hunt', () => {
  it('should keep a finite aria-valuenow when handle width equals the track width', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )

    const view = render(() => (
      <SSliderRoot>
        <SSliderBar component="div" data-testid="bar">
          <SSliderHandle component="button">Handle</SSliderHandle>
        </SSliderBar>
      </SSliderRoot>
    ))
    const bar = view.getByTestId('bar')
    const handle = view.getByRole('slider')

    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 20))
    vi.spyOn(handle, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 20))

    fireEvent.pointerDown(handle, {clientX: 50, clientY: 10, offsetX: 50, offsetY: 10})
    fireEvent.pointerMove(globalThis.window, {clientX: 120, clientY: 10})

    const valueNow = handle.getAttribute('aria-valuenow')
    expect(valueNow).not.toBe('NaN')
    expect(Number.isFinite(Number(valueNow))).toBe(true)
  })
})
