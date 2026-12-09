import {FillGradient, Texture, TextureSource} from 'pixi.js'
import {vi} from 'vitest'
/** Geometry tests do not rasterize gradients; the actual browser covers their pixels. */
export const mockGradientTextures = () => {
  vi.spyOn(FillGradient.prototype, 'buildGradient').mockImplementation(
    function build(this: FillGradient) {
      this.texture ??= new Texture({source: new TextureSource({height: 1, width: 1})})
    },
  )
}
