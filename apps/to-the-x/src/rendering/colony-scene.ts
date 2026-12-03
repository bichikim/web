import {DirectionalLight, Mesh3D, PhongMaterial, SphereGeometry, Vector3, View3D} from '@pixi/3d'
import {Container} from 'pixi.js'
import {planetEnvironmentKnown} from '../game/discovery'
import {layoutSystemPlanets} from '../game/generation/system-layout'
import type {GameState, Planet} from '../game/types'
import type {ThemePalette} from '../theme/colors'
import {createColonyTexture} from './colony-texture'
import {createColonyTerrain} from '../game/generation/colony-terrain'
import {colonyPlots} from './colony-plots'
import {createColonyPlotProjection} from './project-colony-plots'
import {createColonyStars} from './colony-stars'
import {stellarLayout} from './stellar-layout'
import {surfaceLight} from './surface-light'
import {SYSTEM_DISPLAY} from './system-display'

/* eslint-disable no-magic-numbers -- Globe scale and lighting are visual values. */
const CENTER = {x: 0, y: 0, z: 0}
const GLOBE_FRAMING = 1.65
const CAMERA_DISTANCE = 5
const orbitAngle = ({x, y, z}: Vector3) => ({
  pitch: Math.atan2(y, Math.hypot(x, z)),
  yaw: Math.atan2(x, z),
})

const colonyLight = (state: GameState, planet: Planet) => {
  const position = layoutSystemPlanets(state, planet.system, SYSTEM_DISPLAY).find(
    ({planet: body}) => body.id === planet.id,
  )
  const stars = stellarLayout(state, planet.system).map(({body, x, y}) => ({
    luminosity: body.luminosity,
    x,
    y,
  }))
  const light = position === undefined ? null : surfaceLight(position, stars)
  return light === null ? {x: -0.8, y: 0.5, z: 0.65} : {x: light.x, y: -light.y, z: 0.65}
}

type ColonyPalette = Pick<ThemePalette, 'muted' | 'paper'>

export const createColonyScene = (planet: Planet, state: GameState, palette: ColonyPalette) => {
  const scene = new Container({eventMode: 'none'})
  const backdrop = createColonyStars(state.seed, palette.paper)
  const view = new View3D({
    background: null,
    environment: {groundColor: 0x626f83, intensity: 0.23, skyColor: 0x8395a9},
  })
  const terrain = planetEnvironmentKnown(state, planet)
    ? createColonyTerrain(planet, state.seed)
    : undefined
  const surface = terrain === undefined ? undefined : createColonyTexture(planet, terrain)
  const isHome = planet.id === state.origin.planet
  const plots = terrain !== undefined && planet.colony ? colonyPlots(planet, terrain, isHome) : []
  const color = terrain === undefined ? palette.muted : planet.color
  const geometry = new SphereGeometry({heightSegments: 32, radius: 1, widthSegments: 64})
  const material = new PhongMaterial({
    baseColor: surface === undefined ? color : 0xffffff,
    baseColorTexture: surface,
    shininess: 48,
    specularStrength: 0.12,
  })
  const globe = new Mesh3D({geometry, material, rotation: {x: 0.17, y: 0, z: -0.22}})
  const sun = new DirectionalLight({
    color: 0xfff4e6,
    intensity: 3.1,
    position: colonyLight(state, planet),
  })
  sun.lookAt(CENTER)
  view.root.addChild(globe, sun)
  const developed = plots.filter((plot) =>
    isHome ? plot.district === 0 : plot.district !== undefined,
  )
  const focus = developed
    .reduce((direction, {cell}) => direction.add(cell.center), new Vector3())
    .applyAffineMatrix4(globe.getGlobalTransform())
  const framing = orbitAngle(focus)
  view.camera.mode = 'orthographic'
  scene.addChild(backdrop.graphic, view)
  const projection = createColonyPlotProjection(view, globe, plots)
  const facilityFraming = (id: string) => {
    const anchor = projection.anchor(id)
    return anchor === undefined
      ? undefined
      : orbitAngle(new Vector3().copyFrom(anchor).applyAffineMatrix4(globe.getGlobalTransform()))
  }
  const aim = (pitch: number, yaw: number) => {
    const horizontal = CAMERA_DISTANCE * Math.cos(pitch)
    view.camera.position.set(
      horizontal * Math.sin(yaw),
      CAMERA_DISTANCE * Math.sin(pitch),
      horizontal * Math.cos(yaw),
    )
    view.camera.lookAt(CENTER)
    backdrop.aim(view.width, view.height, pitch, yaw)
  }
  const resize = (width: number, height: number) => {
    view.setSize(width, height)
    view.camera.orthographicSize = GLOBE_FRAMING * Math.max(1, width / height)
  }
  const destroy = () => {
    if (!scene.destroyed) {
      scene.destroy({children: true})
    }
    geometry.destroy()
    material.destroy()
    surface?.destroy(true)
  }
  return {
    aim,
    destroy,
    facilityFraming,
    framing,
    project: projection.project,
    recolor: (next: ColonyPalette) => {
      if (terrain === undefined) {
        material.baseColor = next.muted
      }
      backdrop.recolor(next.paper)
    },
    resize,
    scene,
  }
}
