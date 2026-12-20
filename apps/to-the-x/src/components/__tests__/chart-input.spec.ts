/** @vitest-environment jsdom */
import {createRoot, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {useChartCamera} from '../../use-chart-camera'
import {createChartInput} from '../chart-input'

const createSurface = () => {
  const captured = new Set<number>()
  const surface = Object.assign(document.createElement('div'), {
    hasPointerCapture: (pointer: number) => captured.has(pointer),
    releasePointerCapture: (pointer: number) => captured.delete(pointer),
    setPointerCapture: (pointer: number) => captured.add(pointer),
  })
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 200, 100))
  return surface
}
const pointerEvent = (surface: HTMLDivElement, pointer: number, x: number) =>
  Object.defineProperties(new MouseEvent('pointermove', {button: 0, clientX: x, clientY: 70}), {
    currentTarget: {value: surface},
    pointerId: {value: pointer},
    target: {value: surface},
  }) as PointerEvent & {currentTarget: HTMLDivElement}

describe('createChartInput', () => {
  it('should turn two pointer inputs into a pinch and clear canceled or lost captures', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 's-0'}),
      dispose,
    }))
    const input = createChartInput({camera, enabled: () => true})
    const surface = createSurface()
    input.onPointerDown(pointerEvent(surface, 1, 70))
    flush()
    input.onPointerDown(pointerEvent(surface, 2, 170))
    flush()
    expect(surface.hasPointerCapture(2)).toBe(true)
    input.onPointerMove(pointerEvent(surface, 2, 270))
    flush()
    expect(camera.view()).toEqual({scale: 2, x: 50, y: 0})
    input.onPointerCancel(pointerEvent(surface, 2, 270))
    flush()
    expect(surface.hasPointerCapture(2)).toBe(false)
    input.onLostPointerCapture(pointerEvent(surface, 1, 70))
    flush()
    input.onPointerMove(pointerEvent(surface, 1, 170))
    flush()
    expect(camera.view()).toEqual({scale: 2, x: 50, y: 0})
    expect(camera.dragging()).toBe(false)
    expect(camera.canSelect()).toBe(false)
    dispose()
  })

  it('should preserve small tap movements at a narrow chart fit', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 'map'}),
      dispose,
    }))
    const input = createChartInput({camera, enabled: () => true, unitsPerPixel: () => 2})
    const surface = createSurface()
    input.onPointerDown(pointerEvent(surface, 1, 70))
    input.onPointerMove(pointerEvent(surface, 1, 73))
    flush()
    expect(camera.canSelect()).toBe(true)
    expect(surface.hasPointerCapture(1)).toBe(false)
    input.onPointerMove(pointerEvent(surface, 1, 76))
    flush()
    expect(camera.canSelect()).toBe(false)
    expect(surface.hasPointerCapture(1)).toBe(true)
    dispose()
  })

  it('should prevent page scrolling only while the interactive map handles the wheel', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 's-0'}),
      dispose,
    }))
    const surface = createSurface()
    const wheel = Object.defineProperty(
      new WheelEvent('wheel', {
        cancelable: true,
        clientX: 120,
        clientY: 70,
        deltaY: -100,
      }),
      'currentTarget',
      {value: surface},
    ) as WheelEvent & {currentTarget: HTMLDivElement}
    createChartInput({camera, enabled: () => false}).onWheel(wheel)
    flush()
    expect(wheel.defaultPrevented).toBe(false)
    expect(camera.view().scale).toBe(1)
    createChartInput({camera, enabled: () => true}).onWheel(wheel)
    flush()
    expect(wheel.defaultPrevented).toBe(true)
    expect(camera.view().scale).toBeGreaterThan(1)
    expect(camera.view().x).toBe(0)
    expect(camera.view().y).toBe(0)
    dispose()
  })
  it('should anchor zoom to the same screen point when the responsive map uses different world units', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 'map'}),
      dispose,
    }))
    const surface = createSurface()
    const wheel = Object.defineProperty(
      new WheelEvent('wheel', {cancelable: true, clientX: 170, clientY: 70, deltaY: -100}),
      'currentTarget',
      {value: surface},
    ) as WheelEvent & {currentTarget: HTMLDivElement}
    createChartInput({camera, enabled: () => true, unitsPerPixel: () => 2}).onWheel(wheel)
    flush()
    const view = camera.view()
    // The cursor is 50 CSS pixels from center, or 100 world units at this fit.
    expect((100 * view.scale + view.x) / 2).toBeCloseTo(50)
    expect(view.y).toBe(0)
    dispose()
  })
})
