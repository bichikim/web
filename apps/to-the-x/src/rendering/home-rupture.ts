import {type Container, Graphics} from 'pixi.js'
import type {SurfacePoint} from './surface-light'

/* eslint-disable no-magic-numbers -- Relative coordinates and colors define this vector artwork. */
const DURATION = 1200
const FRAGMENTS = [
  {angle: -2.62, distance: 0.82, size: 0.38},
  {angle: -1.58, distance: 0.92, size: 0.28},
  {angle: -0.49, distance: 0.76, size: 0.47},
  {angle: 0.6, distance: 0.96, size: 0.26},
  {angle: 1.45, distance: 0.57, size: 0.5},
  {angle: 2.36, distance: 1.04, size: 0.23},
] as const

export const drawHomeDebris = (graphic: Graphics, center: SurfacePoint, radius: number): void => {
  for (const [index, {angle, distance, size}] of FRAGMENTS.entries()) {
    const x = center.x + Math.cos(angle) * radius * distance
    const y = center.y + Math.sin(angle) * radius * distance
    const edge = radius * size
    const corners = Array.from({length: 5}, (_, corner) => {
      const bearing = angle + (corner * Math.PI * 2) / 5
      const length = edge * (corner % 2 === 0 ? 1 : 0.73)
      return [x + Math.cos(bearing) * length, y + Math.sin(bearing) * length]
    }).flat()
    graphic
      .poly(corners)
      .fill(index % 2 === 0 ? 0x986b58 : 0x676063)
      .stroke({alpha: 0.8, color: 0xe5b590, width: radius * 0.06})
  }
}

interface RupturePosition extends SurfacePoint {
  readonly radius: number
}

export const attachHomeRupture = (scene: Container, {x, y, radius}: RupturePosition) => {
  const graphic = new Graphics({eventMode: 'none', label: 'home-rupture'})
  const labels = scene.getChildByLabel('system-labels')
  scene.addChildAt(graphic, labels === null ? scene.children.length : scene.getChildIndex(labels))
  return (elapsed: number): boolean => {
    graphic.clear()
    if (elapsed >= DURATION) {
      return false
    }
    const progress = elapsed / DURATION
    const fade = (1 - progress) ** 2
    const spread = 1 - (1 - progress) ** 3
    graphic
      .circle(x, y, radius * (1 + spread * 5))
      .stroke({alpha: fade * 0.88, color: 0xffb36c, width: radius * (0.33 - progress * 0.24)})
      .circle(x, y, radius * (0.85 + spread * 4))
      .stroke({alpha: fade * 0.52, color: 0xeb5e47, width: radius * 0.14})
      .circle(x, y, radius * (1.35 + progress * 0.5))
      .fill({alpha: Math.max(0, 1 - progress * 6), color: 0xffe2be})
    for (const {angle, distance, size} of FRAGMENTS) {
      const movement = radius * (distance + spread * (2.4 + size * 5))
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      const tail = radius * (0.12 + spread * 0.8)
      graphic
        .moveTo(x + dx * (movement - tail), y + dy * (movement - tail))
        .lineTo(x + dx * movement, y + dy * movement)
        .stroke({alpha: fade, color: 0xffb36c, width: radius * size * 0.55})
    }
    return true
  }
}
