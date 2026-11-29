import {
  BufferImageSource,
  Container,
  Graphics,
  Rectangle,
  type Renderer,
  Sprite,
  Texture,
} from 'pixi.js'
import {projectShadow} from './project-shadow'
import type {SurfacePoint} from './surface-light'

const MASK_RESOLUTION = 3
const SHADOW_REACH = 120
const SHADOW_OPACITY = 0.52
const FEATHER_STEP = 1

/** Projects the hull's exact drawn coverage opposite the light. The returned layer owns its texture. */
export const createMothershipShadow = (
  hull: Graphics,
  light: SurfacePoint,
  renderer: Pick<Renderer, 'extract'>,
): Container => {
  const angle = Math.atan2(-light.y, -light.x)
  const target = new Container()
  const silhouette = new Graphics(hull.context)
  silhouette.rotation = hull.rotation - angle
  target.addChild(silhouette)
  const bounds = target.getLocalBounds()
  const left = Math.floor(bounds.minX) - 1
  const top = Math.floor(bounds.minY) - 1
  const frame = new Rectangle(
    left,
    top,
    Math.ceil(bounds.maxX) + 1 - left,
    Math.ceil(bounds.maxY) + 1 - top,
  )
  const mask = renderer.extract.pixels({
    antialias: true,
    frame,
    resolution: MASK_RESOLUTION,
    target,
  })
  target.destroy({children: true})

  const {height, pixels, width} = projectShadow(mask, SHADOW_REACH * MASK_RESOLUTION, FEATHER_STEP)
  const texture = new Texture({
    source: new BufferImageSource({
      format: 'rgba8unorm',
      height,
      resource: pixels,
      width,
    }),
  })
  const sprite = new Sprite(texture)
  sprite.position.set(left, top)
  sprite.scale.set(1 / MASK_RESOLUTION)
  sprite.once('destroyed', () => texture.destroy(true))
  const shadow = new Container({alpha: SHADOW_OPACITY * hull.alpha, eventMode: 'none'})
  shadow.position.copyFrom(hull.position)
  shadow.rotation = angle
  shadow.scale.copyFrom(hull.scale)
  shadow.addChild(sprite)
  return shadow
}
