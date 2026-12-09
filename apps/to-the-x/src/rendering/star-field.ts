/* eslint-disable no-magic-numbers -- Normalized quad corners and triangle indices describe fixed GPU topology. */
import {
  BufferUsage,
  Container,
  Geometry,
  Buffer as GpuBuffer,
  Mesh,
  Rectangle,
  Shader,
  UniformGroup,
} from 'pixi.js'
import {GALAXY_FRAME, type GalaxyCatalog} from '../game/generation/galaxy'
import type {CameraView} from '../use-chart-camera'
import {starData} from './star-data'
import {starViewport} from './star-viewport'
import vertex from './star-field.vert?raw'
import fragment from './star-field.frag?raw'
const POINT_SIZE = 1.6
const CLOSE_ZOOM = 256
const CLOSE_SIZE = 12
const STRIDE = 3
export interface StarField {
  readonly scene: Container
  readonly updateScale: (scale: number) => void
  readonly destroy: () => void
}
/** Keeps overview instances static; deep zoom uploads only visible stars in clip coordinates. */
export const createStarField = (catalog: GalaxyCatalog) => {
  const instances = starData(catalog.systems, {x: 0, y: 0}, {x: 1, y: 1})
  const buffer = new GpuBuffer({data: instances, usage: BufferUsage.VERTEX + BufferUsage.COPY_DST})
  const geometry = new Geometry({
    attributes: {
      aPosition: {
        buffer: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
        format: 'float32x2',
      },
      aStar: {buffer, format: 'float32x3', instance: true},
    },
    indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
    instanceCount: catalog.systems.length,
  })
  const uniforms = new UniformGroup({
    uDirect: {type: 'f32', value: 0},
    uInverseScale: {type: 'f32', value: 1},
    uPixelToClip: {type: 'vec2<f32>', value: new Float32Array([0, 0])},
    uPointSize: {type: 'f32', value: POINT_SIZE},
  })
  const shader = Shader.from({
    gl: {fragment, name: 'galaxy-stars', vertex},
    resources: {starUniforms: uniforms},
  })
  const scene = new Mesh({geometry, shader})
  scene.eventMode = 'none'
  scene.boundsArea = new Rectangle(0, 0, GALAXY_FRAME.width, GALAXY_FRAME.height)
  let signature = ''
  return {
    destroy: () => {
      scene.destroy()
      geometry.destroy(true)
      shader.destroy()
    },
    scene,
    updateCamera: (view: CameraView, width: number, height: number, fit: number) => {
      const key = `${view.scale}:${view.x}:${view.y}:${width}:${height}:${fit}`
      if (key === signature) {
        return
      }
      signature = key
      const close = view.scale >= CLOSE_ZOOM
      const data = close ? starViewport(catalog, view, {fit, height, width}) : instances
      if (buffer.data !== data) {
        buffer.data = data
        buffer.update()
        geometry.instanceCount = data.length / STRIDE
      }
      scene.visible = data.length > 0
      uniforms.uniforms.uDirect = close ? 1 : 0
      uniforms.uniforms.uPixelToClip = new Float32Array([2 / width, -2 / height])
      uniforms.uniforms.uPointSize =
        POINT_SIZE +
        (CLOSE_SIZE - POINT_SIZE) *
          Math.min(1, Math.log2(Math.max(1, view.scale)) / Math.log2(CLOSE_ZOOM))
      uniforms.update()
    },
    updateScale: (scale: number) => {
      uniforms.uniforms.uInverseScale = 1 / scale
      uniforms.update()
    },
  }
}
