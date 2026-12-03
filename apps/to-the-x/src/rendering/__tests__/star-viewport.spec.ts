import {describe, expect, it} from 'vitest'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {focusedCamera} from '../navigation-camera'
import {starViewport} from '../star-viewport'

describe('starViewport', () => {
  it('should project a deeply zoomed star to its exact cursor position without packing the full galaxy', () => {
    const world = {galaxy: 'barred' as const, seed: 731}
    const catalog = galaxyCatalog(world)
    const view = focusedCamera('s-a', world)
    const data = starViewport(catalog, view, {fit: 1, height: 420, width: 700})
    expect(data.length).toBeGreaterThanOrEqual(3)
    expect(data.length).toBeLessThan(30)
    expect(Array.from(data).every(Number.isFinite)).toBe(true)
    const closest = Array.from({length: data.length / 3}, (_, index) =>
      Math.hypot(data[index * 3], data[index * 3 + 1]),
    )
    expect(Math.min(...closest)).toBeLessThan(1e-6)
  })
})
