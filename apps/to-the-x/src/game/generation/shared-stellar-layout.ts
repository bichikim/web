import type {StellarObject} from '../stellar-objects'
import type {StellarGlyph} from './stellar-layout'
import {stellarOrbit, type StellarPhase} from './stellar-orbit'
import {stellarRadiusAU} from './stellar-radius'
import {type OrbitPosition, SYSTEM_CENTER} from './layout'
const DISPLAY = {
  beltClearance: 10,
  boundary: 224,
  hierarchyMaximum: 4,
  hierarchyMinimum: 2,
  margin: 1,
  minimumRadius: 5,
  radius: 12,
  separation: 72,
}
interface OrbitalFrame extends StellarPhase {
  readonly eccentricity: number
  readonly axis: number
}
const component = (body: StellarObject, radius: number, frame: OrbitalFrame): StellarGlyph => ({
  body,
  orbit: {
    rotation: frame.rotation + (frame.axis < 0 ? Math.PI : 0),
    semiMajor: Math.abs(frame.axis),
    semiMinor: Math.abs(frame.axis) * Math.sqrt(1 - frame.eccentricity ** 2),
    x: SYSTEM_CENTER.x - frame.axis * frame.eccentricity * Math.cos(frame.rotation),
    y: SYSTEM_CENTER.y - frame.axis * frame.eccentricity * Math.sin(frame.rotation),
  },
  radius,
  x: SYSTEM_CENTER.x + frame.axis * frame.x,
  y: SYSTEM_CENTER.y + frame.axis * frame.y,
})
const displayRadii = (bodies: readonly (StellarObject | undefined)[]): readonly number[] => {
  const physical = bodies.map((body) => {
    const radius = body === undefined ? 0 : stellarRadiusAU(body)
    return Number.isFinite(radius) ? radius : 0
  })
  const largest = Math.max(Number.MIN_VALUE, ...physical)
  return physical.map((radius) =>
    Math.max(DISPLAY.minimumRadius, (radius / largest) * DISPLAY.radius),
  )
}
const translate = (glyph: StellarGlyph, x: number, y: number): StellarGlyph => ({
  ...glyph,
  orbit:
    glyph.orbit === undefined
      ? undefined
      : {...glyph.orbit, x: glyph.orbit.x + x, y: glyph.orbit.y + y},
  x: glyph.x + x,
  y: glyph.y + y,
})
const fit = (glyphs: readonly StellarGlyph[], boundary: number): readonly StellarGlyph[] => {
  const extent = Math.max(
    ...glyphs.map(
      (glyph) => Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius,
    ),
  )
  const factor = Math.min(1, (boundary - DISPLAY.margin) / extent)
  return glyphs.map((glyph) => ({
    ...glyph,
    orbit:
      glyph.orbit === undefined
        ? undefined
        : {
            ...glyph.orbit,
            semiMajor: glyph.orbit.semiMajor * factor,
            semiMinor: glyph.orbit.semiMinor * factor,
            x: SYSTEM_CENTER.x + (glyph.orbit.x - SYSTEM_CENTER.x) * factor,
            y: SYSTEM_CENTER.y + (glyph.orbit.y - SYSTEM_CENTER.y) * factor,
          },
    radius: glyph.radius * factor,
    x: SYSTEM_CENTER.x + (glyph.x - SYSTEM_CENTER.x) * factor,
    y: SYSTEM_CENTER.y + (glyph.y - SYSTEM_CENTER.y) * factor,
  }))
}
/** Fits a mass-balanced pair or hierarchical triple into one shared planetary region. */
export const sharedStellarLayout = (
  bodies: readonly [StellarObject, StellarObject, StellarObject?],
  positions: readonly OrbitPosition[],
  seed: number,
): readonly StellarGlyph[] => {
  const [primary, inner, outer] = bodies
  const first = positions.find(
    ({planet}) => planet.belt === undefined && planet.satellite === undefined,
  )
  const boundary = Math.min(
    first === undefined ? DISPLAY.boundary : first.distance - first.radius,
    ...positions
      .filter(({planet}) => planet.belt !== undefined)
      .map((position) => position.distance - DISPLAY.beltClearance),
  )
  const pairMass = primary.mass + inner.mass
  const eccentricity = inner.eccentricity ?? 0
  const phase = stellarOrbit(seed, inner.id, eccentricity)
  const unit = Math.hypot(phase.x, phase.y)
  const physical = first?.planet.formation?.orbit
  const axis = Math.max(
    DISPLAY.separation / unit,
    first === undefined || physical === undefined ? 0 : (inner.orbit! / physical) * first.distance,
  )
  const frame = {...phase, eccentricity}
  const [primaryRadius, innerRadius, outerRadius] = displayRadii(bodies)
  const pair = [
    component(primary, primaryRadius, {...frame, axis: (-axis * inner.mass) / pairMass}),
    component(inner, innerRadius, {...frame, axis: (axis * primary.mass) / pairMass}),
  ]
  if (outer === undefined) {
    return fit(pair, boundary)
  }
  const outerPhase = stellarOrbit(seed, outer.id, outer.eccentricity ?? 0)
  const ratio = Math.min(
    DISPLAY.hierarchyMaximum,
    Math.max(DISPLAY.hierarchyMinimum, Math.log1p(outer.orbit! / inner.orbit!)),
  )
  const outerAxis = (axis * unit * ratio) / Math.hypot(outerPhase.x, outerPhase.y)
  const mass = pairMass + outer.mass
  const offset = (-outerAxis * outer.mass) / mass
  return fit(
    [
      ...pair.map((glyph) => translate(glyph, offset * outerPhase.x, offset * outerPhase.y)),
      component(outer, outerRadius, {
        ...outerPhase,
        axis: (outerAxis * pairMass) / mass,
        eccentricity: outer.eccentricity ?? 0,
      }),
    ],
    boundary,
  )
}
