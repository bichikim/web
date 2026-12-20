/**
 * @vitest-environment jsdom
 */
import {expect, it, vi} from 'vitest'
import {useCameraGestures} from '../use-camera-gestures'

it('should release pointer capture when the viewport blurs during drag', () => {
  const viewport = document.createElement('div') as HTMLDivElement & {
    setPointerCapture: (id: number) => void
    releasePointerCapture: (id: number) => void
  }
  viewport.hasPointerCapture = vi.fn(() => true)
  viewport.setPointerCapture = vi.fn()
  viewport.releasePointerCapture = vi.fn()
  viewport.focus = vi.fn()

  const gestures = useCameraGestures({
    onLeave: vi.fn(),
    onReset: vi.fn(),
    onTransform: vi.fn(),
    viewport: () => viewport,
  })

  viewport.addEventListener('pointerdown', gestures.handlePointerDown)
  viewport.addEventListener('blur', gestures.handleBlur)

  const PointerEventConstructor =
    globalThis.PointerEvent ??
    class extends MouseEvent {
      readonly pointerId: number
      constructor(type: string, init: MouseEventInit & {pointerId?: number}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 0
      }
    }

  viewport.dispatchEvent(
    new PointerEventConstructor('pointerdown', {bubbles: true, button: 0, pointerId: 42}),
  )
  expect(viewport.setPointerCapture).toHaveBeenCalledWith(42)

  viewport.dispatchEvent(new FocusEvent('blur', {bubbles: true}))

  expect(viewport.releasePointerCapture).toHaveBeenCalledWith(42)
})
