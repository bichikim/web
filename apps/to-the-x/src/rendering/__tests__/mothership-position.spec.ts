import {Rectangle} from 'pixi.js'
import {expect, it} from 'vitest'
import {mothershipPosition} from '../mothership-position'

it('should move around the planet at the same altitude when a moon blocks the preferred angle', () => {
  const body = {radius: 10, x: 0, y: 0}
  const options = {
    bodies: [body],
    footprint: new Rectangle(-3, -2, 6, 4),
    orbit: {body, phase: 0},
    preferred: body,
    rotation: 0,
    scale: 1,
  }
  const preferred = mothershipPosition(options)
  const moon = {...preferred, radius: 3}
  const shifted = mothershipPosition({...options, bodies: [body, moon]})
  const clearance = (target: typeof body) =>
    Math.hypot(
      Math.max(Math.abs(shifted.x - target.x) - 3, 0),
      Math.max(Math.abs(shifted.y - target.y) - 2, 0),
    ) - target.radius

  expect(shifted).not.toEqual(preferred)
  expect(clearance(body)).toBeCloseTo(6)
  expect(clearance(moon)).toBeGreaterThanOrEqual(6)
})
