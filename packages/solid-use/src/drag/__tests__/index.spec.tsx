/**
 * @vitest-environment jsdom
 */

import {render} from '@solidjs/testing-library'
import {describe, expect, it, vi} from 'vitest'
import {useDrag} from '..'

describe('useDrag', () => {
  it.each(['pointerup', 'pointercancel', 'blur'])(
    'should end the active drag when %s is dispatched',
    (eventType) => {
      const callback = vi.fn()
      const view = render(() => {
        const drag = useDrag(callback)
        return <div onPointerDown={drag.onPointerDown} />
      })
      const element = view.container.firstElementChild!
      element.dispatchEvent(
        new MouseEvent('pointerdown', {bubbles: true, clientX: 10, clientY: 20}),
      )
      globalThis.dispatchEvent(new Event(eventType))
      expect(callback).toHaveBeenCalledTimes(2)
      globalThis.dispatchEvent(new Event('mouseup'))
      globalThis.dispatchEvent(new MouseEvent('pointermove', {clientX: 30, clientY: 40}))

      expect(callback).toHaveBeenCalledTimes(2)
      expect(callback).toHaveBeenNthCalledWith(
        2,
        'end',
        expect.objectContaining({
          currentPoint: {x: 10, y: 20},
          startPoint: {x: 10, y: 20},
        }),
      )
      view.unmount()
    },
  )
})

it('should only move or end a drag for its initiating pointer', () => {
  const callback = vi.fn()
  const view = render(() => {
    const drag = useDrag(callback)
    return <div onPointerDown={drag.onPointerDown} />
  })
  const target = view.container.firstElementChild!
  const pointerEvent = (type: string, pointerId: number, clientX = 0) =>
    Object.assign(new MouseEvent(type, {bubbles: true, clientX}), {pointerId})
  target.dispatchEvent(pointerEvent('pointerdown', 1))
  globalThis.dispatchEvent(new TouchEvent('touchmove'))
  globalThis.dispatchEvent(pointerEvent('pointermove', 2, 90))
  globalThis.dispatchEvent(pointerEvent('pointerup', 2))
  expect(callback).toHaveBeenCalledTimes(1)
  globalThis.dispatchEvent(pointerEvent('pointermove', 1, 12))
  expect(callback).toHaveBeenNthCalledWith(
    2,
    'move',
    expect.objectContaining({currentPoint: {x: 12, y: 0}}),
  )
  globalThis.dispatchEvent(pointerEvent('pointerup', 1))
  expect(callback).toHaveBeenNthCalledWith(3, 'end', expect.any(Object))
})
