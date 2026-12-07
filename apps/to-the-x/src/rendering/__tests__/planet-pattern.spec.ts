import {describe, expect, it, vi} from 'vitest'
import {Graphics} from 'pixi.js'
import {drawPlanetPattern} from '../planet-pattern'
import {generateSystem} from '../../game/generation/universe'
const planet = generateSystem(731, 's-gr').planets.find((body) => body.formation !== null)!
const position = {x: 100, y: 100}
describe('drawPlanetPattern', () => {
  it('should repeat the same cosmetic surface without changing planet state', () => {
    const before = structuredClone(planet)
    const first = new Graphics()
    const second = new Graphics()
    const firstBands = vi.spyOn(first, 'poly')
    const secondBands = vi.spyOn(second, 'poly')
    drawPlanetPattern(first, planet, position)
    drawPlanetPattern(second, planet, position)
    expect(firstBands.mock.calls).toEqual(secondBands.mock.calls)
    expect(planet).toEqual(before)
    first.destroy()
    second.destroy()
  })
  it('should keep subtle filled bands within the surface without adding outline strokes or spots', () => {
    const graphic = new Graphics()
    const bands = vi.spyOn(graphic, 'poly')
    const strokes = vi.spyOn(graphic, 'stroke')
    const circles = vi.spyOn(graphic, 'circle')
    for (let id = 0; id < 12; id += 1) {
      drawPlanetPattern(
        graphic,
        {...planet, formation: {...planet.formation!, kind: 'gas-giant'}, id: `gas-${id}`},
        position,
      )
    }
    expect(bands).toHaveBeenCalled()
    expect(circles).not.toHaveBeenCalled()
    bands.mockClear()
    for (let id = 0; id < 12; id += 1) {
      drawPlanetPattern(
        graphic,
        {
          ...planet,
          formation: {...planet.formation!, kind: 'rocky', surface: undefined},
          id: `rock-${id}`,
        },
        position,
      )
    }
    expect(circles).not.toHaveBeenCalled()
    expect(bands).toHaveBeenCalled()
    expect(strokes).not.toHaveBeenCalled()
    for (const [points] of bands.mock.calls) {
      const vertices = points as number[]
      for (let index = 0; index < vertices.length; index += 2) {
        expect(
          Math.hypot(vertices[index] - position.x, vertices[index + 1] - position.y),
        ).toBeLessThanOrEqual(planet.radius + 0.001)
      }
    }
    graphic.destroy()
  })
  it('should include both plain and patterned planets without changing their simulation data', () => {
    const fills = Array.from({length: 24}, (_, id) => {
      const graphic = new Graphics()
      const fill = vi.spyOn(graphic, 'fill')
      drawPlanetPattern(graphic, {...planet, id: `surface-${id}`}, position)
      const count = fill.mock.calls.length
      graphic.destroy()
      return count
    })
    expect(fills).toContain(0)
    expect(fills.some((count) => count > 0)).toBe(true)
  })
})
