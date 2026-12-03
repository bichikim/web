import {Camera3D, DirectionalLight, Geometry3D, Mesh3D, PhongMaterial, View3D} from '@pixi/3d'
import {Container} from 'pixi.js'
import type {ThemePalette} from '../theme/colors'
import {createColonyStars} from './colony-stars'
import {type StationFace, stationModel} from './station-model'

/* eslint-disable no-magic-numbers -- Framing, lighting, and face indices are visual parameters. */
const triangulate = [0, 1, 2, 0, 2, 3]

type StationPalette = Pick<ThemePalette, StationFace['material'] | 'paper'>

const createSurface = (faces: readonly StationFace[], color: string) => {
  const geometry = new Geometry3D({
    indices: new Uint32Array(
      faces.flatMap((_, index) => triangulate.map((corner) => index * 4 + corner)),
    ),
    normals: new Float32Array(faces.flatMap(({normal, points}) => points.flatMap(() => normal))),
    positions: new Float32Array(faces.flatMap(({points}) => points.flat())),
  })
  const finish = new PhongMaterial({
    baseColor: color,
    shininess: 32,
    specularStrength: 0.46,
  })
  return {finish, geometry, mesh: new Mesh3D({geometry, material: finish})}
}

export const createStationPreview = (seed: number, modules: number, palette: StationPalette) => {
  const {faces, focus} = stationModel(modules)
  const extent = faces.reduce(
    (largest, {points}) =>
      Math.max(largest, ...points.map(([x, y, z]) => Math.hypot(x, y - focus.y, z))),
    0,
  )
  const framing = extent * 1.18
  const distance = extent * 3
  const camera = new Camera3D({far: distance * 2, mode: 'orthographic'})
  const view = new View3D({
    autoResize: true,
    camera,
    environment: {groundColor: 0x70808a, skyColor: 0xb2c2cc},
    eventMode: 'none',
  })
  const materials = new Set(faces.map(({material}) => material))
  const surfaces = Array.from(materials, (token) => ({
    ...createSurface(
      faces.filter(({material}) => material === token),
      palette[token],
    ),
    token,
  }))
  const light = new DirectionalLight({color: 0xfff4e6, intensity: 2.1})
  light.position.set(-19, focus.y + 29, 22)
  light.lookAt(focus)
  view.root.addChild(light, ...surfaces.map(({mesh}) => mesh))
  const stars = createColonyStars(seed, palette.paper)
  const scene = new Container({eventMode: 'none'})
  scene.addChild(stars.graphic, view)
  return {
    aim: (width: number, height: number, pitch: number, yaw: number) => {
      const horizontal = distance * Math.cos(pitch)
      camera.orthographicSize = framing * Math.max(1, width / height)
      camera.position.set(
        horizontal * Math.sin(yaw),
        focus.y + distance * Math.sin(pitch),
        horizontal * Math.cos(yaw),
      )
      camera.lookAt(focus)
      stars.aim(width, height, pitch, yaw)
    },
    destroy: () => {
      if (!scene.destroyed) {
        scene.destroy({children: true})
      }
      for (const {finish, geometry} of surfaces) {
        finish.destroy()
        geometry.destroy()
      }
    },
    recolor: (next: StationPalette) => {
      for (const {finish, token} of surfaces) {
        finish.baseColor = next[token]
      }
      stars.recolor(next.paper)
    },
    scene,
  }
}
