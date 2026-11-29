import {Graphics} from 'pixi.js'
import {createRandom} from '../game/generation/random'

/* eslint-disable no-magic-numbers -- Star density, brightness and lens width are tuned for the colony view. */
const STAR_COUNT = 720

/** Draws a seeded sky from the camera direction, with the stars treated as infinitely distant. */
export const createColonyStars = (seed: number, color: string) => {
  const random = createRandom(seed, 'colony-stars')
  const stars = Array.from({length: STAR_COUNT}, () => {
    const y = 2 * random() - 1
    const longitude = random() * 2 * Math.PI
    const ring = Math.sqrt(1 - y * y)
    return {
      alpha: 0.16 + random() * 0.43,
      radius: random() < 0.08 ? 1.15 : 0.55,
      x: ring * Math.cos(longitude),
      y,
      z: ring * Math.sin(longitude),
    }
  })
  const graphic = new Graphics({
    eventMode: 'none',
    label: 'colony-stars',
    tint: color,
  })
  const aim = (width: number, height: number, pitch: number, yaw: number) => {
    const horizontal = Math.cos(pitch)
    const vertical = Math.sin(pitch)
    const cosYaw = Math.cos(yaw)
    const sinYaw = Math.sin(yaw)
    const focal = Math.min(width, height) * 0.55
    graphic.clear()
    for (const star of stars) {
      const axial = star.x * sinYaw + star.z * cosYaw
      const depth = -axial * horizontal - star.y * vertical
      if (depth > 0) {
        const scale = focal / depth
        const x = width / 2 + (star.x * cosYaw - star.z * sinYaw) * scale
        const y = height / 2 - (star.y * horizontal - axial * vertical) * scale
        if (x >= 0 && x <= width && y >= 0 && y <= height) {
          graphic.circle(x, y, star.radius).fill({alpha: star.alpha, color: 0xffffff})
        }
      }
    }
  }
  const recolor = (next: string) => {
    graphic.tint = next
  }
  return {aim, graphic, recolor}
}
