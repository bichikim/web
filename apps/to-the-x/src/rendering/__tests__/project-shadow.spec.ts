import {expect, it} from 'vitest'
import {projectShadow} from '../project-shadow'

it('should cast from the actual silhouette and fade only downstream of an obstruction', () => {
  const mask = new Uint8ClampedArray(4 * 4 * 3)
  mask[3] = 255
  mask[39] = 255

  const shadow = projectShadow({height: 3, pixels: mask, width: 4}, 3)
  const alpha = (row: number) =>
    Array.from(
      {length: shadow.width},
      (_, column) => shadow.pixels[4 * (row * shadow.width + column) + 3],
    )

  expect(alpha(0)).toEqual([255, 170, 85, 0, 0, 0, 0])
  expect(alpha(1)).toEqual([0, 0, 0, 0, 0, 0, 0])
  expect(alpha(2)).toEqual([0, 255, 170, 85, 0, 0, 0])
})

it('should feather across the light rays while retaining the dark interior and clear space', () => {
  const mask = new Uint8ClampedArray(9 * 4)
  for (const row of [2, 3, 4, 5, 6]) {
    mask[row * 4 + 3] = 255
  }
  const shadow = projectShadow({height: 9, pixels: mask, width: 1}, 3, 1)
  const alpha = (row: number) => shadow.pixels[row * shadow.width * 4 + 3]

  expect(alpha(4)).toBe(255)
  expect(alpha(2)).toBeLessThan(alpha(4))
  expect(alpha(1)).toBeGreaterThan(0)
  expect(alpha(1)).toBeLessThan(alpha(2))
  expect(alpha(1)).toBe(alpha(7))
})
