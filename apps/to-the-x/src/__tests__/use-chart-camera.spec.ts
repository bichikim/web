import {createRoot, createSignal, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {chartContext, focusedCamera} from '../rendering/navigation-camera'
import {useChartCamera} from '../use-chart-camera'

describe('useChartCamera', () => {
  it('should cross the scale gap faster with repeated input while preserving the cursor world point', () => {
    const clock = vi.spyOn(Date, 'now')
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({
        enabled: () => true,
        initial: () => ({scale: 100000, x: 0, y: 0}),
        maximum: 1000000,
        scope: () => 'map',
        zoomRange: () => ({end: 10000, start: 100}),
      }),
      dispose,
    }))
    const anchor = {x: 30, y: -20}
    for (let index = 0; index < 18; index += 1) {
      clock.mockReturnValue(index * 40)
      camera.zoomInput(Math.exp(-0.2), anchor)
      flush()
      const view = camera.view()
      expect((anchor.x - view.x) / view.scale).toBeCloseTo(anchor.x / 100000)
      expect((anchor.y - view.y) / view.scale).toBeCloseTo(anchor.y / 100000)
    }
    expect(camera.view().scale).toBeLessThanOrEqual(100)
    expect(100000 * Math.exp(-0.2 * 18)).toBeGreaterThan(1000)
    camera.reset()
    flush()
    clock.mockReturnValue(1000)
    camera.zoomInput(0.8)
    flush()
    expect(camera.view().scale).toBeCloseTo(80000)
    clock.mockRestore()
    dispose()
  })
  it('should zoom around the pointer while keeping that world point fixed and respecting limits', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 's-0'}),
      dispose,
    }))
    camera.zoom(2, {x: 100, y: -40})
    flush()
    expect(camera.view()).toEqual({scale: 2, x: -100, y: 40})
    camera.zoom(0.5, {x: 100, y: -40})
    flush()
    expect(camera.view()).toEqual({scale: 1, x: 0, y: 0})
    camera.zoom(100)
    flush()
    expect(camera.view().scale).toBe(8)
    camera.zoom(0.0001)
    flush()
    expect(camera.view().scale).toBe(0.5)
    camera.zoom(Number.NaN)
    flush()
    expect(camera.view().scale).toBe(0.5)
    dispose()
  })

  it('should preserve taps but pan after the drag threshold and suppress the release selection', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 's-0'}),
      dispose,
    }))
    camera.begin(1, {x: 0, y: 0})
    flush()
    camera.move(1, {x: 2, y: 2})
    flush()
    camera.end(1)
    flush()
    expect(camera.canSelect()).toBe(true)
    expect(camera.view()).toEqual({scale: 1, x: 0, y: 0})
    camera.begin(2, {x: 0, y: 0})
    flush()
    camera.move(2, {x: 20, y: 10})
    flush()
    expect(camera.dragging()).toBe(true)
    expect(camera.view()).toEqual({scale: 1, x: 20, y: 10})
    camera.end(2)
    flush()
    expect(camera.dragging()).toBe(false)
    expect(camera.canSelect()).toBe(false)
    camera.begin(3, {x: 0, y: 0})
    flush()
    camera.end(3)
    flush()
    expect(camera.canSelect()).toBe(true)
    dispose()
  })

  it('should pinch around the moving midpoint and continue panning without a jump after a finger lifts', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({enabled: () => true, scope: () => 's-0'}),
      dispose,
    }))
    camera.begin(1, {x: -50, y: 0})
    flush()
    camera.begin(2, {x: 50, y: 0})
    flush()
    camera.move(2, {x: 150, y: 0})
    flush()
    expect(camera.view()).toEqual({scale: 2, x: 50, y: 0})
    camera.move(1, {x: -25, y: 0})
    flush()
    expect(camera.view()).toEqual({scale: 1.75, x: 62.5, y: 0})
    camera.end(2)
    flush()
    camera.move(1, {x: -15, y: 0})
    flush()
    expect(camera.view()).toEqual({scale: 1.75, x: 72.5, y: 0})
    camera.end(1)
    flush()
    expect(camera.canSelect()).toBe(false)
    dispose()
  })

  it('should reset only on a new focus and preserve pan and zoom while map input is disabled', () => {
    const {camera, dispose, setScope, setEnabled} = createRoot((dispose) => {
      const [scope, setScope] = createSignal('s-0')
      const [enabled, setEnabled] = createSignal(true)
      return {camera: useChartCamera({enabled, scope}), dispose, setEnabled, setScope}
    })
    camera.zoom(2)
    flush()
    setScope('s-0')
    flush()
    expect(camera.view().scale).toBe(2)
    setScope('s-1')
    flush()
    expect(camera.view()).toEqual({scale: 1, x: 0, y: 0})
    camera.zoom(2)
    flush()
    camera.begin(1, {x: 0, y: 0})
    flush()
    camera.move(1, {x: 20, y: -30})
    flush()
    setEnabled(false)
    flush()
    camera.move(1, {x: 100, y: 100})
    flush()
    camera.zoom(2)
    flush()
    expect(camera.view()).toEqual({scale: 2, x: 20, y: -30})
    expect(camera.dragging()).toBe(false)
    expect(camera.begin(2, {x: 0, y: 0})).toBe(false)
    setEnabled(true)
    flush()
    expect(camera.view()).toEqual({scale: 2, x: 20, y: -30})
    expect(camera.move(1, {x: 100, y: 100})).toBe(false)
    camera.reset()
    flush()
    expect(camera.view()).toEqual({scale: 1, x: 0, y: 0})
    dispose()
  })
  it('should cross map levels without resetting the gesture or changing the focused world point', () => {
    const {camera, dispose, setLevel} = createRoot((dispose) => {
      const [level, setLevel] = createSignal('system')
      return {
        camera: useChartCamera({
          enabled: () => level() !== 'ship',
          initial: () => focusedCamera('s-1'),
          maximum: () => focusedCamera('s-1').scale * 8,
          scope: () => 'same-focus-request',
        }),
        dispose,
        setLevel,
      }
    })
    camera.begin(1, {x: 0, y: 0})
    flush()
    camera.zoom(0.2)
    flush()
    const overview = camera.view()
    expect(chartContext(overview)).toEqual({system: 's-1', view: 'galaxy'})
    setLevel('galaxy')
    flush()
    expect(camera.view()).toEqual(overview)
    camera.zoom(5)
    flush()
    setLevel('system')
    flush()
    const focused = focusedCamera('s-1')
    expect(camera.view().scale).toBe(focused.scale)
    expect(camera.view().x).toBeCloseTo(focused.x, 6)
    expect(camera.view().y).toBeCloseTo(focused.y, 6)
    expect(camera.move(1, {x: 10, y: 0})).toBe(true)
    camera.reset()
    flush()
    expect(camera.view()).toEqual(focusedCamera('s-1'))
    camera.reset(focusedCamera('s-2'))
    flush()
    expect(chartContext(camera.view())).toEqual({system: 's-2', view: 'system'})
    dispose()
  })
  it('should keep a nearby resolved star anchored instead of magnifying the cursor selection offset', () => {
    const {camera, dispose} = createRoot((dispose) => ({
      camera: useChartCamera({
        enabled: () => true,
        resolveAnchor: () => ({x: 100, y: 0}),
        scope: () => 'map',
      }),
      dispose,
    }))
    camera.zoom(2, {x: 98, y: 0})
    flush()
    expect(camera.view()).toEqual({scale: 2, x: -100, y: 0})
    expect(100 * camera.view().scale + camera.view().x).toBe(100)
    dispose()
  })
})
