import {BufferImageSource, Container} from 'pixi.js'
import {expect, it} from 'vitest'
import {createPlanetShadows} from '../planet-shadow'

it('should share a shadow texture with soft sides, a dark core, and a fading end', () => {
  const owner = new Container()
  const createShadow = createPlanetShadows(owner)
  expect(createShadow({x: 100, y: 50}, 10, null)).toBeNull()
  const shadow = createShadow({x: 100, y: 50}, 10, {x: 1, y: 0})!
  const moonShadow = createShadow({x: 110, y: 60}, 3, {x: 1, y: 0})!
  expect(moonShadow.texture).toBe(shadow.texture)
  expect(shadow.getBounds().maxX).toBeCloseTo(100)
  expect(shadow.height).toBe(20)
  const source = shadow.texture.source as BufferImageSource
  const {pixelWidth, pixelHeight, resource} = source
  const pixels = new Uint8Array(resource as Uint8Array)
  const middle = pixelHeight / 2
  const middleEdge = Math.round(pixelHeight / 32)
  const alpha = (column: number, row: number) => pixels[(row * pixelWidth + column) * 4 + 3]
  expect(alpha(0, 0)).toBe(0)
  expect(alpha(0, middleEdge)).toBeGreaterThan(0)
  expect(alpha(0, middleEdge)).toBeLessThan(alpha(0, middle))
  expect(alpha(pixelWidth - 1, middle)).toBe(0)
  owner.addChild(shadow, moonShadow)
  owner.destroy({children: true})
  expect(source.destroyed).toBe(true)
})
