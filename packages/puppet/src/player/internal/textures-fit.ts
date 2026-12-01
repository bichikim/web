import type {PuppetPart} from '../document'
import type {PoffoTextureLimits} from '../poffo-file/types'
import {textureDimensions} from './texture-dimensions'

export const texturesFit = (parts: readonly PuppetPart[], limits: PoffoTextureLimits): boolean => {
  const sources = new Set(parts.map((part) => part.texture.src))
  let pixels = 0
  for (const source of sources) {
    const size = textureDimensions(source)
    if (size === undefined) {
      return false
    }
    const {width, height} = size
    if (Math.min(width, height) < 1 || Math.max(width, height) > limits.edge) {
      return false
    }
    pixels += width * height
    if (pixels > limits.pixels) {
      return false
    }
  }
  return true
}
