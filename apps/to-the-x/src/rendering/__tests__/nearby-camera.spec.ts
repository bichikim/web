import {describe, expect, it} from 'vitest'
import {GALAXY_FRAME, galaxyCatalog} from '../../game/generation/galaxy'
import {nearbyCamera} from '../nearby-camera'
import {chartContext, systemPosition} from '../navigation-camera'

describe('nearbyCamera', () => {
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should frame 5–10 nearby stars around the departure in a %s galaxy across viewport shapes',
    (galaxy) => {
      const world = {galaxy, seed: 731}
      const position = systemPosition('s-a', world)
      for (const size of [
        {height: 420, width: 1000},
        {height: 700, width: 420},
      ]) {
        const view = nearbyCamera(world, 's-a', size)
        const fit = Math.min(size.width / GALAXY_FRAME.width, size.height / GALAXY_FRAME.height)
        const halfWidth = size.width / (2 * fit * view.scale)
        const halfHeight = size.height / (2 * fit * view.scale)
        const visible = galaxyCatalog(world).visible({
          bottom: position.y + halfHeight,
          left: position.x - halfWidth,
          right: position.x + halfWidth,
          top: position.y - halfHeight,
        })
        expect(visible.length).toBeGreaterThanOrEqual(5)
        expect(visible.length).toBeLessThanOrEqual(10)
        expect((position.x - GALAXY_FRAME.width / 2) * view.scale + view.x).toBeCloseTo(0)
        expect(chartContext(view, world).view).toBe('galaxy')
      }
    },
  )
})
