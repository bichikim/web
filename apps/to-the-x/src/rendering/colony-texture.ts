import {Color, Texture} from 'pixi.js'
import type {Planet} from '../game/types'
import {COAST_HEIGHT, type ColonyTerrain} from '../game/generation/colony-terrain'

/* eslint-disable no-magic-numbers -- Texture resolution, terrain and palette are visual tuning. */
const WIDTH = 512
const HEIGHT = WIDTH / 2
const unit = (value: number) => Math.min(1, Math.max(0, value))

/** Paints the sphere's albedo in planet coordinates so the seam has no lighting discontinuity. */
export const createColonyTexture = (
  planet: Planet,
  terrain: ColonyTerrain,
): Texture | undefined => {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (context === null) {
    return undefined
  }
  const image = context.createImageData(WIDTH, HEIGHT)
  const {hasOcean, heightAt} = terrain
  const palette = new Color(planet.color).toUint8RgbArray()
  const ocean = new Color('#3e7080').toUint8RgbArray()
  for (let row = 0; row < HEIGHT; row += 1) {
    const vertical = (row + 0.5) / HEIGHT
    const latitude = (vertical - 0.5) * Math.PI
    const y = Math.sin(latitude)
    for (let column = 0; column < WIDTH; column += 1) {
      const relief = heightAt(column / WIDTH, vertical)
      const land = hasOcean ? unit((relief - COAST_HEIGHT) * 8) : 1
      const ice = hasOcean ? unit((Math.abs(y) - 0.89 + relief * 0.05) * 12) * 0.65 : 0
      const shade = 0.88 + relief * 0.16
      const offset = (row * WIDTH + column) * 4
      for (let channel = 0; channel < 3; channel += 1) {
        const ground = ocean[channel] * (1 - land) + palette[channel] * shade * land
        image.data[offset + channel] = ground * (1 - ice) + 205 * ice
      }
      image.data[offset + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return Texture.from(canvas)
}
