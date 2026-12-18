import {type Renderer, type RenderTexture, TextureSource} from 'pixi.js'

const MAXIMUM_IDLE_BYTES = 8_388_608
const MAXIMUM_IDLE_TEXTURES = 24
const RGBA_BYTES = 4
const MULTISAMPLE_ATTACHMENTS = 5
const idleTextures = new WeakMap<Renderer, TextureSource[]>()

const byteSize = (source: TextureSource) =>
  source.pixelWidth *
  source.pixelHeight *
  RGBA_BYTES *
  (source.antialias ? MULTISAMPLE_ATTACHMENTS : 1)

/** Releases textures waiting to be used by a mask on this renderer. */
export const destroyMaskTexturePool = (renderer: Renderer) => {
  idleTextures.get(renderer)?.forEach((source) => source.destroy())
  idleTextures.delete(renderer)
}

/** Reuses a render target with the exact pixel size and sampling mode requested by the mask. */
export const resizeMaskTexture = (
  renderer: Renderer,
  texture: RenderTexture,
  [width, height]: readonly [width: number, height: number],
  resolution: number,
) => {
  const {source} = texture
  if (source.pixelWidth !== width || source.pixelHeight !== height) {
    let idle = idleTextures.get(renderer)
    if (idle === undefined) {
      idle = []
      idleTextures.set(renderer, idle)
    }
    const index = idle.findLastIndex(
      (candidate) =>
        candidate.pixelWidth === width &&
        candidate.pixelHeight === height &&
        candidate.antialias === source.antialias,
    )
    const [reused] = index === -1 ? [] : idle.splice(index, 1)
    const cacheable =
      (source.pixelWidth > 1 || source.pixelHeight > 1) && byteSize(source) <= MAXIMUM_IDLE_BYTES
    if (reused !== undefined || cacheable) {
      texture.source = reused ?? new TextureSource({antialias: source.antialias, height, width})
      if (cacheable) {
        idle.push(source)
        let bytes = idle.reduce((total, candidate) => total + byteSize(candidate), 0)
        while (idle.length > MAXIMUM_IDLE_TEXTURES || bytes > MAXIMUM_IDLE_BYTES) {
          const expired = idle.shift()!
          bytes -= byteSize(expired)
          expired.destroy()
        }
      } else {
        source.destroy()
      }
    }
  }
  texture.resize(width / resolution, height / resolution, resolution)
  // Pixi emits no resize event when the backing dimensions stay fixed.
  texture.update()
}
