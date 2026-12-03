import {
  Container3D,
  CubeGeometry,
  DirectionalLight,
  FlatMaterial,
  Mesh3D,
  PhongMaterial,
  Sprite3D,
  View3D,
} from '@pixi/3d'
import {Texture} from 'pixi.js'
import type {ThemePalette} from '../theme/colors'
import {createMothershipCamera} from './mothership-camera'
import {
  MOTHERSHIP_GEOMETRY as hull,
  MOTHERSHIP_DRIVE_GLOW,
  MOTHERSHIP_SECTION_BORE,
} from './mothership-design'
import {revolveMothership} from './mothership-mesh'

/* eslint-disable no-magic-numbers -- Model fittings, lighting, and camera dimensions are visual. */
const CENTER = {x: 0, y: 0, z: 0}
const NOZZLE = hull.drive.y * 0.78
const REAR = hull.driveFace
const DRIVE_END = REAR + hull.driveDepth
const CORE_DEPTH = 2.38
const BEVEL = 0.6
const RAIL_ANGLES = [Math.PI / 2, (7 * Math.PI) / 6, (11 * Math.PI) / 6]

const driveGlowTexture = () => {
  const image = document.createElement('canvas')
  image.width = 64
  image.height = 64
  const context = image.getContext('2d')
  if (context === null) {
    return undefined
  }
  const center = image.width / 2
  const halo = context.createRadialGradient(center, center, 0, center, center, center)
  for (const {color, offset} of MOTHERSHIP_DRIVE_GLOW) {
    halo.addColorStop(offset, color)
  }
  context.fillStyle = halo
  context.fillRect(0, 0, image.width, image.height)
  return Texture.from(image)
}

const sleeveGeometry = () => {
  const {radius, ringDepth} = hull
  const bore = MOTHERSHIP_SECTION_BORE
  return revolveMothership([
    [0, bore],
    [0, radius.y - BEVEL],
    [BEVEL, radius.y],
    [ringDepth - BEVEL, radius.y],
    [ringDepth, radius.y - BEVEL],
    [ringDepth, bore],
    [0, bore],
  ])
}

const nozzleGeometry = () =>
  revolveMothership([
    [REAR, NOZZLE],
    [REAR, hull.drive.y - BEVEL],
    [REAR + BEVEL, hull.drive.y],
    [DRIVE_END - BEVEL, hull.drive.y],
    [DRIVE_END, hull.drive.y - BEVEL],
    [DRIVE_END, 0],
    [REAR + 2.4, 0],
    [REAR + 2.4, NOZZLE * 0.57],
    [REAR, NOZZLE],
  ])

const nozzleTrim = (inner: number, outer: number, depth: number) =>
  revolveMothership([
    [REAR + depth, inner],
    [REAR + depth, outer],
  ])

type MothershipPalette = Pick<
  ThemePalette,
  'hull-drive' | 'hull-face' | 'hull-joint' | 'hull-stripe' | 'signal'
>

const mothershipColors = (palette: MothershipPalette) => ({
  armor: palette['hull-face'],
  drive: palette['hull-drive'],
  glow: palette.signal,
  joint: palette['hull-joint'],
  stripe: palette['hull-stripe'],
})

const createParts = (palette: MothershipPalette) => {
  const geometry = {
    box: new CubeGeometry(),
    core: nozzleTrim(0, 2.7, CORE_DEPTH),
    nozzle: nozzleGeometry(),
    rim: nozzleTrim(NOZZLE, NOZZLE + 0.65, -0.015),
    sleeve: sleeveGeometry(),
  }
  const colors = mothershipColors(palette)
  const materials = {
    armor: new PhongMaterial({
      baseColor: colors.armor,
      shininess: 42,
      specularStrength: 0.62,
    }),
    drive: new PhongMaterial({baseColor: colors.drive, shininess: 52}),
    glow: new FlatMaterial({baseColor: colors.glow}),
    joint: new PhongMaterial({baseColor: colors.joint, shininess: 24}),
    selected: new PhongMaterial({baseColor: '#a2c3bd', shininess: 42, specularStrength: 0.62}),
    stripe: new PhongMaterial({baseColor: colors.stripe}),
    white: new FlatMaterial({baseColor: '#effff8'}),
  }
  return {geometry, materials}
}

type Parts = ReturnType<typeof createParts>

const addStruts = ({geometry, materials}: Parts, group: Container3D, x: number, drive: boolean) => {
  const gap = drive ? -DRIVE_END : hull.ringSpacing - hull.ringDepth
  const rise = drive ? MOTHERSHIP_SECTION_BORE - hull.drive.y * 0.52 : 0
  const radius = drive ? MOTHERSHIP_SECTION_BORE - rise / 2 : MOTHERSHIP_SECTION_BORE + 0.28
  for (const angle of RAIL_ANGLES) {
    const mount = new Container3D()
    const strut = new Mesh3D({
      geometry: geometry.box,
      material: materials.joint,
      position: {x, y: radius, z: 0},
    })
    strut.scale.set(Math.hypot(gap, rise) + 0.9, 1.65, 2.1)
    strut.rotation.z = Math.atan2(rise, gap)
    mount.rotation.x = angle
    mount.addChild(strut)
    group.addChild(mount)
  }
}

const addRing = (parts: Parts, root: Container3D, index: number, total: number) => {
  const {geometry, materials} = parts
  const ring = new Container3D({position: {x: index * hull.ringSpacing, y: 0, z: 0}})
  const sleeve = new Mesh3D({geometry: geometry.sleeve, material: materials.armor})
  ring.addChild(sleeve)
  if (index + 1 < total) {
    addStruts(parts, ring, (hull.ringDepth + hull.ringSpacing) / 2, false)
  }
  for (const side of [-1, 1]) {
    const stripe = new Mesh3D({
      geometry: geometry.box,
      material: materials.stripe,
      position: {x: hull.ringDepth / 2, y: 0, z: side * hull.radius.y},
    })
    stripe.scale.set(hull.ringDepth * 0.51, 0.7, 0.24)
    ring.addChild(stripe)
  }
  root.addChild(ring)
  return sleeve
}

const addDrive = (parts: Parts, root: Container3D) => {
  const {geometry, materials} = parts
  addStruts(parts, root, DRIVE_END / 2, true)
  root.addChild(
    new Mesh3D({geometry: geometry.nozzle, material: materials.drive}),
    new Mesh3D({geometry: geometry.rim, material: materials.glow}),
    new Mesh3D({geometry: geometry.core, material: materials.white}),
  )
}

export const createMothershipPreview = (
  sections: number,
  palette: MothershipPalette,
  onSection: (index: number) => void,
) => {
  const parts = createParts(palette)
  const framing = createMothershipCamera(sections)
  const view = new View3D({
    autoResize: true,
    camera: framing.camera,
    environment: {groundColor: 0x70808a, skyColor: 0xb2c2cc},
  })
  const model = new Container3D({position: {...CENTER, x: framing.origin}})
  const light = new DirectionalLight({color: 0xfff4e6, intensity: 2.25})
  light.position.set(-22, 31, 25)
  light.lookAt(CENTER)
  view.root.addChild(model, light)
  const sleeves = Array.from({length: sections}, (_, index) =>
    addRing(parts, model, index, sections),
  )
  sleeves.forEach((sleeve, index) => {
    sleeve.cursor = 'pointer'
    sleeve.on('pointertap', () => onSection(index))
  })
  addDrive(parts, model)
  const glowTexture = driveGlowTexture()
  if (glowTexture !== undefined) {
    model.addChild(
      new Sprite3D({
        alpha: 0.8,
        position: {...CENTER, x: REAR + CORE_DEPTH - 0.06},
        texture: glowTexture,
        width: NOZZLE * 2.5,
      }),
    )
  }
  return {
    aim: framing.apply,
    destroy: () => {
      if (!view.destroyed) {
        view.destroy({children: true})
      }
      Object.values(parts.geometry).forEach((geometry) => geometry.destroy())
      Object.values(parts.materials).forEach((material) => material.destroy())
      glowTexture?.destroy(true)
    },
    highlight: (section: number | undefined) =>
      sleeves.forEach((sleeve, index) => {
        sleeve.material = index === section ? parts.materials.selected : parts.materials.armor
      }),
    pickSide: (enabled: boolean) => {
      view.eventMode = enabled ? 'static' : 'none'
      for (const sleeve of sleeves) {
        sleeve.eventMode = enabled ? 'static' : 'none'
      }
    },
    recolor: (next: MothershipPalette) => {
      const colors = mothershipColors(next)
      const {armor, drive, glow, joint, stripe} = parts.materials
      armor.baseColor = colors.armor
      drive.baseColor = colors.drive
      glow.baseColor = colors.glow
      joint.baseColor = colors.joint
      stripe.baseColor = colors.stripe
    },
    scene: view,
    target: framing.target,
  }
}
