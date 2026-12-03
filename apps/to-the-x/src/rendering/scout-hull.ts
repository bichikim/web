import {Graphics} from 'pixi.js'

/* eslint-disable no-magic-numbers -- Local coordinates and colors define the chart artwork. */
const HULL_SCALE = 0.125

/** Draws the capsule carrier's low hull, separate survey capsule, and paired rear thrusters. */
export const createScoutHull = (): Graphics => {
  const hull = new Graphics()
    .poly([-14, 1, -9, -4, 9, -6, 14, -2, 13, 1, 6, 5, -8, 7, -13, 5])
    .fill(0x334953)
    .poly([-14, 1, -9, -4, 9, -6, 14, -2, 8, 2, -8, 4])
    .fill(0x879da9)
    .poly([5, -5, 10, -8, 14, -7, 15, -4, 11, -1, 6, -2])
    .fill(0x506b78)
    .poly([7, 3, 12, 1, 15, 2, 15, 5, 10, 8, 6, 7])
    .fill(0x4d6976)
    .poly([-9, 0, -6, -2, -2, -1, -4, 1, -8, 2])
    .fill(0xc0dae2)
    .ellipse(1, 0, 7, 4)
    .fill(0x2b404a)
    .circle(1, -2, 5.6)
    .fill(0x54717f)
    .moveTo(5.5, -5.3)
    .bezierCurveTo(2.9, -8.7, -1.8, -8.1, -3.6, -4.7)
    .bezierCurveTo(-5.5, -1.4, -2.6, 1.1, 0.8, 0.2)
    .bezierCurveTo(3.1, -0.4, 4.6, -2.4, 5.5, -5.3)
    .closePath()
    .fill(0xadc2cc)
    .poly([12, 4, 14, 3, 14, 4, 12, 5])
    .fill(0xa8d5d8)
  hull.scale.set(HULL_SCALE)
  return hull
}
