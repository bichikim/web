import {BufferImageSource, type Container, Sprite, Texture} from 'pixi.js'
import type {SurfacePoint} from './surface-light'

const SHADOW_LENGTH = 14
const SHADOW_OPACITY = 192
const EDGE_FRACTION = 0.18
const TEXTURE_WIDTH = 128
const TEXTURE_HEIGHT = 64
const CHANNEL_COUNT = 4
const ALPHA_CHANNEL = 3
const SMOOTHSTEP_COEFFICIENT = 3

const createShadowTexture = (): Texture => {
  const pixels = new Uint8Array(TEXTURE_WIDTH * TEXTURE_HEIGHT * CHANNEL_COUNT)
  for (let row = 0; row < TEXTURE_HEIGHT; row += 1) {
    const across = Math.abs((2 * row) / (TEXTURE_HEIGHT - 1) - 1)
    const edge = Math.min(1, (1 - across) / EDGE_FRACTION)
    const feather = edge * edge * (SMOOTHSTEP_COEFFICIENT - 2 * edge)
    for (let column = 0; column < TEXTURE_WIDTH; column += 1) {
      const lengthFade = 1 - column / (TEXTURE_WIDTH - 1)
      const alpha = (row * TEXTURE_WIDTH + column) * CHANNEL_COUNT + ALPHA_CHANNEL
      pixels[alpha] = Math.round(SHADOW_OPACITY * feather * lengthFade)
    }
  }
  return new Texture({
    source: new BufferImageSource({
      format: 'rgba8unorm',
      height: TEXTURE_HEIGHT,
      resource: pixels,
      width: TEXTURE_WIDTH,
    }),
  })
}

/** Makes directional shadow sprites sharing a texture tied to the system scene's lifetime. */
export const createPlanetShadows = (owner: Container) => {
  let texture: Texture | undefined
  owner.once('destroyed', () => texture?.destroy(true))
  return (position: SurfacePoint, radius: number, light: SurfacePoint | null): Sprite | null => {
    if (light === null) {
      return null
    }
    texture ??= createShadowTexture()
    const shadow = new Sprite({eventMode: 'none', texture})
    shadow.anchor.set(0, 1 / 2)
    shadow.position.copyFrom(position)
    shadow.rotation = Math.atan2(-light.y, -light.x)
    shadow.width = radius * SHADOW_LENGTH
    shadow.height = radius * 2
    return shadow
  }
}
