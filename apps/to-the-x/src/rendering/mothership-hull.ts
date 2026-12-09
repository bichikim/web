import {FillGradient, Graphics, Rectangle} from 'pixi.js'
import {themeColor} from '../theme/theme'
import {
  type MothershipObstacle,
  type MothershipOrbit,
  mothershipPosition,
} from './mothership-position'
import {surfaceLight, type SurfacePoint, type SurfaceSource} from './surface-light'
import {MOTHERSHIP_DRIVE_GLOW, MOTHERSHIP_GEOMETRY} from './mothership-design'

/* eslint-disable no-magic-numbers -- Projected dimensions and colors define this canvas artwork. */
const {
  bore: BORE,
  drive: DRIVE,
  driveDepth: DRIVE_DEPTH,
  driveFace: DRIVE_FACE,
  radius: RADIUS,
  ringDepth: RING_DEPTH,
  ringSpacing: RING_SPACING,
} = MOTHERSHIP_GEOMETRY
const TILT = -Math.PI / 9
const HULL_SCALE = 0.135
const ELLIPSE_HANDLE = 0.55228475
const CURVE_SMOOTHNESS = 0.99
const MAX_RENDERED_RINGS = 64

interface HullStyle {
  /** Completed hull sections in build order. */
  readonly sections: number
  /** Whether the propulsion unit is lit. */
  readonly ready: boolean
  /** Preferred chart position before moving clear of celestial disks. */
  readonly preferred: SurfacePoint
  /** Body and preferred angle while orbiting. Omitted while travelling. */
  readonly orbit?: MothershipOrbit
  /** Celestial disks the whole hull must clear. */
  readonly bodies: readonly MothershipObstacle[]
  /** Stars supplying directional light. */
  readonly lights: readonly SurfaceSource[]
}

interface WallStyle {
  /** Projected length along the hull axis. */
  readonly depth: number
  /** Ellipse radii, with negative x drawing the inside wall. */
  readonly radius: SurfacePoint
  /** Surface fill for this projected wall. */
  readonly color: string | number | FillGradient
}

const traceHalfEllipse = (
  hull: Graphics,
  center: number,
  radius: SurfacePoint,
  direction: number,
) => {
  const endY = radius.y * direction
  const handleX = radius.x * ELLIPSE_HANDLE
  const handleY = endY * ELLIPSE_HANDLE
  hull
    .bezierCurveTo(
      center + handleX,
      -endY,
      center + radius.x,
      -handleY,
      center + radius.x,
      0,
      CURVE_SMOOTHNESS,
    )
    .bezierCurveTo(
      center + radius.x,
      handleY,
      center + handleX,
      endY,
      center,
      endY,
      CURVE_SMOOTHNESS,
    )
}

const traceEllipse = (hull: Graphics, center: number, radius: SurfacePoint): Graphics => {
  hull.moveTo(center, -radius.y)
  traceHalfEllipse(hull, center, radius, 1)
  traceHalfEllipse(hull, center, {x: -radius.x, y: radius.y}, -1)
  return hull.closePath()
}

const drawWall = (hull: Graphics, face: number, {depth, radius, color}: WallStyle) => {
  const end = face + depth
  hull.moveTo(face, -radius.y).lineTo(end, -radius.y)
  traceHalfEllipse(hull, end, radius, 1)
  hull.lineTo(face, radius.y)
  traceHalfEllipse(hull, face, radius, -1)
  hull.closePath().fill(color)
}

const drawRingWalls = (hull: Graphics, face: number, color: WallStyle['color']) => {
  drawWall(hull, face, {color: 0x34474d, depth: RING_DEPTH, radius: {x: -BORE.x, y: BORE.y}})
  drawWall(hull, face, {color, depth: RING_DEPTH, radius: RADIUS})
}

const wallLighting = (hull: Graphics, side: number): FillGradient => {
  const gradient = new FillGradient({
    colorStops: [
      {color: themeColor('hull-wallLight'), offset: 0},
      {color: themeColor('hull-wall'), offset: 0.38},
      {color: themeColor('hull-wallShadow'), offset: 1},
    ],
    end: {x: 0, y: -side * RADIUS.y},
    start: {x: 0, y: side * RADIUS.y},
    textureSize: 64,
    textureSpace: 'global',
    type: 'linear',
  })
  hull.once('destroyed', () => gradient.destroy())
  return gradient
}

const drawRingFace = (hull: Graphics, face: number, litSide: number) => {
  traceEllipse(hull, face, RADIUS).fill(themeColor('hull-face'))
  traceEllipse(hull, face, BORE).cut()
  traceEllipse(hull, face, BORE)
    .stroke({color: themeColor('hull-bore'), width: 0.55})
    .moveTo(face - 4.4, litSide * 11.8)
    .quadraticCurveTo(face, litSide * 14.2, face + 4.4, litSide * 11.8, CURVE_SMOOTHNESS)
    .stroke({alpha: 0.5, cap: 'round', color: 0xc0cdce, width: 0.55})
    .moveTo(face + RADIUS.x + 1.5, litSide * 3.5)
    .lineTo(face + RADIUS.x + 5.5, litSide * 3.5)
    .stroke({color: themeColor('hull-stripe'), width: 0.8})
}

const drawConnectors = (hull: Graphics, face: number) => {
  const nextFace = face + RING_SPACING
  const jointStart = face + RING_DEPTH
  for (const offset of [-10, 0, 10]) {
    hull
      .moveTo(jointStart, offset)
      .lineTo(nextFace, offset)
      .stroke({color: themeColor('hull-joint'), width: 2.8})
      .moveTo(jointStart, offset - 0.7)
      .lineTo(nextFace, offset - 0.7)
      .stroke({color: 0x819296, width: 0.65})
  }
}

const drawDriveMount = (hull: Graphics, angle: number) => {
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  const footX = DRIVE_FACE + DRIVE_DEPTH + DRIVE.x * cosine * 0.8
  const footY = DRIVE.y * sine * 0.8
  const forkX = RADIUS.x * cosine * 0.64 - 1
  const forkY = RADIUS.y * sine * 0.64
  const first = angle - 0.29
  const second = angle + 0.29
  hull
    .moveTo(footX, footY)
    .lineTo(forkX, forkY)
    .stroke({cap: 'round', color: 0x7a8e94, width: 2.5})
    .moveTo(8.1 * Math.cos(first), 12.4 * Math.sin(first))
    .lineTo(forkX, forkY)
    .lineTo(8.1 * Math.cos(second), 12.4 * Math.sin(second))
    .stroke({color: 0x7a8e94, join: 'round', width: 1.65})
}

const drawDrive = (hull: Graphics, ready: boolean) => {
  const opening = {x: 4.7, y: 7.5}
  const coreOffset = 1.7
  drawWall(hull, DRIVE_FACE, {color: themeColor('hull-drive'), depth: DRIVE_DEPTH, radius: DRIVE})
  traceEllipse(hull, DRIVE_FACE, DRIVE).fill(0x788b91)
  traceEllipse(hull, DRIVE_FACE, opening)
    .fill(0x293b43)
    .stroke({color: ready ? themeColor('signal') : 0x66797e, width: 0.75})
  traceEllipse(hull, DRIVE_FACE + 0.8, {x: 2.7, y: 4.9}).fill(0x18252c)
  traceEllipse(hull, DRIVE_FACE + coreOffset, {x: 1.3, y: 2.8}).fill(0x4e6167)
  if (ready) {
    const glow = new FillGradient({
      center: {x: 0.5 + coreOffset / (2 * opening.x), y: 0.5},
      colorStops: [...MOTHERSHIP_DRIVE_GLOW],
      outerCenter: {x: 0.5, y: 0.5},
      outerRadius: 0.5,
      textureSize: 64,
      type: 'radial',
    })
    traceEllipse(hull, DRIVE_FACE, opening).fill(glow)
    traceEllipse(hull, DRIVE_FACE + coreOffset, {x: 1.05, y: 2.3}).fill(0xf3fff9)
    hull.once('destroyed', () => glow.destroy())
  }
}

export const mothershipHullPosition = (
  style: Pick<HullStyle, 'bodies' | 'orbit' | 'preferred' | 'sections'>,
): SurfacePoint => {
  const sections = Math.min(MAX_RENDERED_RINGS, Math.max(1, style.sections))
  const left = DRIVE_FACE - DRIVE.x
  const right = (sections - 1) * RING_SPACING + RING_DEPTH + RADIUS.x
  const footprint = new Rectangle(left, -RADIUS.y, right - left, 2 * RADIUS.y)
  return mothershipPosition({
    bodies: style.bodies,
    footprint,
    orbit: style.orbit,
    preferred: style.preferred,
    rotation: TILT,
    scale: HULL_SCALE,
  })
}

/** Keeps the aft propulsion assembly at the chart marker as the rings extend forward. */
export const createMothershipHull = (
  style: HullStyle,
  position = mothershipHullPosition(style),
): Graphics => {
  const sections = Math.min(MAX_RENDERED_RINGS, Math.max(1, style.sections))
  const light = surfaceLight(position, style.lights)
  const starSide = light === null ? -1 : light.y * Math.cos(TILT) - light.x * Math.sin(TILT)
  const litSide = starSide < 0 ? -1 : 1
  const hull = new Graphics()
  const wall = light === null ? themeColor('hull-wall') : wallLighting(hull, litSide)
  for (let index = sections - 1; index >= 0; index -= 1) {
    const face = index * RING_SPACING
    if (index < sections - 1) {
      drawConnectors(hull, face)
    }
    drawRingWalls(hull, face, wall)
    if (index === 0) {
      for (const angle of [-1.15, 0.95, 3.04]) {
        drawDriveMount(hull, angle)
      }
    }
    drawRingFace(hull, face, litSide)
  }
  drawDrive(hull, style.ready)
  hull.alpha = style.ready ? 1 : 0.65
  hull.position.set(position.x, position.y)
  hull.rotation = TILT
  hull.scale.set(HULL_SCALE)
  return hull
}
