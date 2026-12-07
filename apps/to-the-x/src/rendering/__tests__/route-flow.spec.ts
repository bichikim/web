import {Graphics} from 'pixi.js'
import {describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {systemPosition} from '../navigation-camera'
import {projectPoint} from '../chart-viewport'
import {drawRouteFlow} from '../route-flow'
import {warpReach} from '../../game/warp-reach'

describe('drawRouteFlow', () => {
  it('should never animate chevrons beyond the reachable distance at any phase', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const target = galaxyCatalog(state).systems.find(
      (marker) => marker.id !== state.origin.system && !warpReach(state, marker.id).reachable,
    )!.id
    const graphic = new Graphics()
    const line = vi.spyOn(graphic, 'lineTo')
    const origin = systemPosition(state.origin.system, state)
    const view = {scale: 100, x: (350 - origin.x) * 100, y: (210 - origin.y) * 100}
    const from = projectPoint(origin, view)
    const to = projectPoint(systemPosition(target, state), view)
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    for (const elapsed of [0, 100, 600]) {
      line.mockClear()
      drawRouteFlow(state, target, graphic, {
        elapsed,
        fit: 1,
        height: 420,
        view,
        width: 700,
      })
      expect(line.mock.calls.length).toBeGreaterThan(0)
      for (const [x, y] of line.mock.calls) {
        const progress =
          ((x - from.x) * (to.x - from.x) + (y - from.y) * (to.y - from.y)) / distance
        expect(
          (progress / view.scale) * galaxyCatalog(state).lightYearsPerUnit,
        ).toBeLessThanOrEqual(warpReach(state, target).maximum)
      }
    }
    graphic.destroy()
  })
  it('should move repeated chevrons toward the selected star and omit them without a destination', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const graphic = new Graphics()
    const move = vi.spyOn(graphic, 'moveTo')
    const origin = systemPosition(state.origin.system, state)
    const viewport = {
      fit: 1,
      height: 420,
      view: {scale: 100, x: (350 - origin.x) * 100, y: (210 - origin.y) * 100},
      width: 700,
    }
    expect(drawRouteFlow(state, state.origin.system, graphic, {...viewport, elapsed: 0})).toBe(
      false,
    )
    const target = galaxyCatalog(state).systems.find(
      (marker) => marker.id !== state.origin.system,
    )!.id
    expect(drawRouteFlow(state, target, graphic, {...viewport, elapsed: 0})).toBe(true)
    const first = move.mock.calls[0]
    expect(move.mock.calls.length).toBeGreaterThan(1)
    move.mockClear()
    drawRouteFlow(state, target, graphic, {...viewport, elapsed: 100})
    const next = move.mock.calls[0]
    const from = systemPosition(state.origin.system, state)
    const to = systemPosition(target, state)
    expect(
      (next[0] - first[0]) * (to.x - from.x) + (next[1] - first[1]) * (to.y - from.y),
    ).toBeGreaterThan(0)
    graphic.destroy()
  })
})
