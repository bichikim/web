import {beforeEach, describe, expect, it, vi} from 'vitest'
import {FillGradient, Graphics} from 'pixi.js'
import {generateSystem} from '../../game/generation/universe'
import {drawPlanetSurface} from '../planet-surface'
import {mockGradientTextures} from './fixtures/gradients'
const planet = generateSystem(731, 's-gr').planets.find((body) => body.formation !== null)!
beforeEach(mockGradientTextures)
describe('planet surface', () => {
  it('should retain the body color, orient the night side away from the light and release its texture', () => {
    const graphic = new Graphics()
    const fill = vi.spyOn(graphic, 'fill')
    drawPlanetSurface(graphic, planet, {color: '#91bd9e', light: {x: -1, y: 0}, x: 100, y: 50})
    expect(fill).toHaveBeenCalledWith('#91bd9e')
    const shading = fill.mock.calls
      .map(([style]) => style)
      .find((style) => style instanceof FillGradient)!
    expect(shading.start.x).toBeLessThan(shading.end.x)
    expect(shading.start.y).toBe(shading.end.y)
    const texture = shading.texture
    graphic.destroy()
    expect(texture.destroyed).toBe(true)
  })
  it('should omit the decorative outline around the filled body', () => {
    const graphic = new Graphics()
    drawPlanetSurface(graphic, planet, {color: '#91bd9e', light: null, x: 100, y: 50})
    const circles = graphic.context.instructions.filter(
      (instruction) =>
        instruction.action === 'stroke' &&
        instruction.data.path.instructions.some((path) => path.action === 'circle'),
    )
    expect(circles).toHaveLength(0)
    graphic.destroy()
  })
})
