interface PixelImage {
  readonly height: number
  readonly pixels: Uint8Array | Uint8ClampedArray
  readonly width: number
}
const CHANNEL_COUNT = 4
const ALPHA_CHANNEL = 3
const OPAQUE = 255
const NEIGHBOR_WEIGHT = 4
const CENTER_WEIGHT = 6
const TOTAL_WEIGHT = 16

const featherRows = (
  pixels: Uint8ClampedArray,
  rowStride: number,
  step: number,
): Uint8ClampedArray => {
  const softened = new Uint8ClampedArray(pixels.length)
  const stride = step * rowStride
  for (let index = ALPHA_CHANNEL; index < pixels.length; index += CHANNEL_COUNT) {
    const outer = (pixels[index - 2 * stride] ?? 0) + (pixels[index + 2 * stride] ?? 0)
    const inner = (pixels[index - stride] ?? 0) + (pixels[index + stride] ?? 0)
    softened[index] =
      (outer + inner * NEIGHBOR_WEIGHT + pixels[index]! * CENTER_WEIGHT) / TOTAL_WEIGHT
  }
  return softened
}

/** Casts from the alpha coverage along each ray, with optional feathering across rays in texels. */
export const projectShadow = (mask: PixelImage, reach: number, featherStep = 0): PixelImage => {
  const {height} = mask
  const width = mask.width + reach
  const pixels = new Uint8ClampedArray(width * height * CHANNEL_COUNT)
  const fade = OPAQUE / reach
  for (let row = 0; row < height; row += 1) {
    let opacity = 0
    for (let column = 0; column < width; column += 1) {
      const caster =
        column < mask.width
          ? mask.pixels[(row * mask.width + column) * CHANNEL_COUNT + ALPHA_CHANNEL]!
          : 0
      opacity = Math.max(caster, opacity - fade)
      pixels[(row * width + column) * CHANNEL_COUNT + ALPHA_CHANNEL] = opacity
    }
  }
  return {
    height,
    pixels: featherStep > 0 ? featherRows(pixels, width * CHANNEL_COUNT, featherStep) : pixels,
    width,
  }
}
