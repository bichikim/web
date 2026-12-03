import type {Rectangle} from 'pixi.js'
import type {SurfacePoint} from './surface-light'

const BODY_MARGIN = 6
const ORBIT_PHASE_STEPS = 24
const ORBIT_RADIUS_STEPS = 24

export interface MothershipObstacle extends SurfacePoint {
  /** Radius of the displayed celestial body in chart units. */
  readonly radius: number
}

export interface MothershipOrbit {
  /** Celestial body at the centre of the orbit. */
  readonly body: MothershipObstacle
  /** Preferred angular position on the displayed orbit in radians. */
  readonly phase: number
}

interface MothershipPositionOptions {
  /** Preferred point, based on the ship's trajectory and fleet offset. */
  readonly preferred: SurfacePoint
  /** Visible hull bounds in the ship's own coordinate space. */
  readonly footprint: Rectangle
  /** Rotation from ship coordinates to the chart plane. */
  readonly rotation: number
  /** Converts the hull's local bounds to chart units. */
  readonly scale: number
  /** Visible celestial disks sharing the chart plane. */
  readonly bodies: readonly MothershipObstacle[]
  /** Resting orbit. Omission keeps the travel position clear of nearby bodies. */
  readonly orbit?: MothershipOrbit
}

interface BlockedRange {
  readonly start: number
  readonly end: number
}

const offsetFromBlockedRanges = (ranges: BlockedRange[]): number => {
  const joined: BlockedRange[] = []
  for (const range of ranges.sort((first, second) => first.start - second.start)) {
    const last = joined.at(-1)
    if (last === undefined || last.end < range.start) {
      joined.push(range)
    } else if (range.end > last.end) {
      joined[joined.length - 1] = {end: range.end, start: last.start}
    }
  }
  const occupied = joined.find(({start, end}) => start < 0 && end > 0)
  if (occupied === undefined) {
    return 0
  }
  return -occupied.start < occupied.end ? occupied.start : occupied.end
}

const clearAcrossHull = ({
  bodies,
  footprint,
  preferred,
  rotation,
  scale,
}: MothershipPositionOptions): SurfacePoint => {
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  const blocked: BlockedRange[] = []
  for (const body of bodies) {
    const dx = body.x - preferred.x
    const dy = body.y - preferred.y
    const along = dx * cosine + dy * sine
    const across = dy * cosine - dx * sine
    const distance = Math.max(footprint.left * scale - along, along - footprint.right * scale, 0)
    const radius = body.radius + BODY_MARGIN
    if (distance < radius) {
      const reach = Math.sqrt(radius ** 2 - distance ** 2)
      blocked.push({
        end: across + reach - footprint.top * scale,
        start: across - reach - footprint.bottom * scale,
      })
    }
  }
  const offset = offsetFromBlockedRanges(blocked)
  return {x: preferred.x - offset * sine, y: preferred.y + offset * cosine}
}

const distanceToHull = (point: SurfacePoint, halfSize: SurfacePoint) =>
  Math.hypot(
    Math.max(Math.abs(point.x) - halfSize.x, 0),
    Math.max(Math.abs(point.y) - halfSize.y, 0),
  )

const rotate = (point: SurfacePoint, angle: number): SurfacePoint => ({
  x: point.x * Math.cos(angle) - point.y * Math.sin(angle),
  y: point.x * Math.sin(angle) + point.y * Math.cos(angle),
})

const orbitRadius = (direction: SurfacePoint, halfSize: SurfacePoint, clearance: number) => {
  let inside = 0
  let outside = clearance + Math.hypot(halfSize.x, halfSize.y)
  for (let index = 0; index < ORBIT_RADIUS_STEPS; index += 1) {
    const middle = (inside + outside) / 2
    const point = {x: direction.x * middle, y: direction.y * middle}
    if (distanceToHull(point, halfSize) < clearance) {
      inside = middle
    } else {
      outside = middle
    }
  }
  return outside
}

/** Fits the hull alongside its orbital body and looks around the body for clearance from other disks. */
export const mothershipPosition = (options: MothershipPositionOptions): SurfacePoint => {
  const {bodies, footprint, orbit, rotation, scale} = options
  if (orbit === undefined) {
    return clearAcrossHull(options)
  }
  const halfSize = {x: (footprint.width * scale) / 2, y: (footprint.height * scale) / 2}
  const centreOffset = rotate(
    {x: footprint.x * scale + halfSize.x, y: footprint.y * scale + halfSize.y},
    rotation,
  )
  const anchor = (phase: number) => {
    const direction = {x: Math.cos(phase), y: Math.sin(phase)}
    const radius = orbitRadius(
      rotate(direction, -rotation),
      halfSize,
      orbit.body.radius + BODY_MARGIN,
    )
    return {
      x: orbit.body.x + direction.x * radius - centreOffset.x,
      y: orbit.body.y + direction.y * radius - centreOffset.y,
    }
  }
  const clearsBody = (position: SurfacePoint, body: MothershipObstacle): boolean => {
    const local = rotate(
      {x: body.x - position.x - centreOffset.x, y: body.y - position.y - centreOffset.y},
      -rotation,
    )
    return distanceToHull(local, halfSize) >= body.radius + BODY_MARGIN
  }
  const otherBodies = bodies.filter((body) => body !== orbit.body)
  const preferred = anchor(orbit.phase)
  if (otherBodies.every((body) => clearsBody(preferred, body))) {
    return preferred
  }
  for (let index = 1; index < ORBIT_PHASE_STEPS; index += 1) {
    const step = Math.ceil(index / 2) * (index % 2 === 0 ? -1 : 1)
    const candidate = anchor(orbit.phase + (step * Math.PI * 2) / ORBIT_PHASE_STEPS)
    if (otherBodies.every((body) => clearsBody(candidate, body))) {
      return candidate
    }
  }
  return clearAcrossHull({...options, preferred})
}
