import {createRoot, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {createGame} from '../game/create'
import {galaxyCatalog} from '../game/generation/galaxy'
import {focusedCamera} from '../rendering/navigation-camera'
import {useChartHover} from '../use-chart-hover'

describe('useChartHover', () => {
  it('should publish the pointed name and its screen position immediately, then clear it on exit', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const onHover = vi.fn()
    const {hover, dispose} = createRoot((dispose) => ({
      dispose,
      hover: useChartHover({
        camera: () => focusedCamera('s-a', state),
        element: () => undefined,
        onHover,
        state: () => state,
      }),
    }))
    hover.show('s-a')
    flush()
    expect(hover.name()).toBe(galaxyCatalog(state).byId.get('s-a')!.name)
    expect(onHover).toHaveBeenLastCalledWith('s-a')
    expect(Object.values(hover.style()).every((value) => /^\d+(\.\d+)?px$/u.test(value))).toBe(true)
    hover.show(null)
    flush()
    expect(hover.name()).toBeUndefined()
    expect(onHover).toHaveBeenLastCalledWith(null)
    dispose()
  })
})
