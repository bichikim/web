import type {Planet} from '../types'
import {beltDistance} from './belt-distance'
export const GALAXY_FRAME = {height: 420, width: 700} as const
export const SYSTEM_CENTER = {x: GALAXY_FRAME.width / 2, y: GALAXY_FRAME.height / 2} as const
const FULL_CIRCLE = Math.PI * 2
const GOLDEN = {integer: 3, root: 5}
const GOLDEN_ANGLE = Math.PI * (GOLDEN.integer - Math.sqrt(GOLDEN.root))
const LAYOUT = {
  angle: 0.35,
  beltInnerRatio: 0.65,
  beltOuterGap: 16,
  inner: 56,
  legacyX: 145,
  legacyY: 195,
  marginFraction: 0.05,
  minimumGap: 7,
  moonAngle: 0.3,
  moonGap: 12,
  moonMargin: 1,
  moonOffset: 30,
  moonSeparation: 2,
  orbitFraction: 0.1,
  orbitMargin: 2,
  parentFraction: 0.45,
  satelliteFraction: 0.12,
  spacingReserve: 0.45,
  span: 112,
}
export interface LayoutOptions {
  /** Fits debris radii to their physical order and neighboring glyphs; omission preserves saved travel geometry. */
  readonly fitBelts?: boolean
  /** Display-only multiplier between planetary orbits; omission preserves stored game coordinates. */
  readonly orbitalSpacing?: number
  /** Innermost planetary orbit in chart units; omitted uses the canonical inner orbit. */
  readonly innerDistance?: number
  /** Multiplies fitted moon distances before the neighboring-orbit limit; omitted uses one. */
  readonly satelliteSpacing?: number
  /** Fits satellite glyphs and orbits inside existing planetary gaps; omitted preserves stored game coordinates. */
  readonly fitSatellites?: boolean
}
export interface OrbitPosition {
  readonly center: {readonly x: number; readonly y: number}
  readonly distance: number
  readonly planet: Planet
  readonly radius: number
  readonly x: number
  readonly y: number
}
const orbitValue = (planet: Planet) =>
  planet.formation?.orbit ?? Math.hypot(planet.x - LAYOUT.legacyX, planet.y - LAYOUT.legacyY)
/** Square-root AU compression preserves physical gap differences within a bounded schematic footprint. */
const layoutBodies = (planets: readonly Planet[], options: LayoutOptions) => {
  return planets
    .filter((planet) => planet.belt === undefined && planet.satellite === undefined)
    .sort(
      (left, right) =>
        (left.formation?.orbit ?? Math.hypot(left.x - LAYOUT.legacyX, left.y - LAYOUT.legacyY)) -
        (right.formation?.orbit ?? Math.hypot(right.x - LAYOUT.legacyX, right.y - LAYOUT.legacyY)),
    )
    .map((planet, index, entries) => {
      const intervals = Math.max(1, entries.length - 1)
      const gap = Math.min(LAYOUT.minimumGap, (LAYOUT.span * LAYOUT.spacingReserve) / intervals)
      const first = Math.sqrt(orbitValue(entries[0]))
      const last = Math.sqrt(orbitValue(entries.at(-1)!))
      const fraction =
        last > first ? (Math.sqrt(orbitValue(planet)) - first) / (last - first) : index / intervals
      const nominal =
        (options.innerDistance ?? LAYOUT.inner) +
        (index * gap + fraction * (LAYOUT.span - intervals * gap)) * (options.orbitalSpacing ?? 1)
      const distance = nominal
      const angle = (index * GOLDEN_ANGLE + LAYOUT.angle) % FULL_CIRCLE
      return {
        center: SYSTEM_CENTER,
        distance,
        planet,
        radius: planet.radius,
        x: SYSTEM_CENTER.x + Math.cos(angle) * distance,
        y: SYSTEM_CENTER.y + Math.sin(angle) * distance,
      }
    })
}

interface SatelliteSpace {
  /** Room inside the adjacent planetary orbits, in chart units. */
  readonly available: number
  /** Display-only moon spacing factor. */
  readonly multiplier: number
  /** Parent orbit in the unexpanded, host-centred coordinate frame. */
  readonly canonicalDistance: number
}
const satelliteOrbits = (
  parent: OrbitPosition,
  satellites: readonly Planet[],
  space: SatelliteSpace,
) => {
  const {available, multiplier, canonicalDistance} = space
  const radii = satellites.map((planet) =>
    Math.min(planet.radius, available * LAYOUT.satelliteFraction),
  )
  const largest = Math.max(0, ...radii)
  const inner =
    parent.radius + largest + Math.min(LAYOUT.moonMargin, available * LAYOUT.marginFraction)
  // Satellite display scale is independent of later interplanetary spacing changes.
  const orbitScale =
    (parent.planet.host === undefined
      ? Math.hypot(parent.planet.x - SYSTEM_CENTER.x, parent.planet.y - SYSTEM_CENTER.y)
      : canonicalDistance) / orbitValue(parent.planet)
  const offsets = satellites.map(
    (planet, index) =>
      planet.satellite!.orbit * orbitScale * multiplier +
      index * Math.min(LAYOUT.moonSeparation, available * LAYOUT.marginFraction) * multiplier +
      inner * (multiplier - 1),
  )
  const scale = Math.min(1, (available - largest - inner) / Math.max(0, ...offsets))
  return satellites.map((planet, index) => ({
    distance: inner + offsets[index] * scale,
    planet,
    radius: radii[index],
  }))
}
const orbitGap = (parent: OrbitPosition, bodies: readonly OrbitPosition[]) => {
  const gap = Math.min(
    parent.distance,
    ...bodies
      .filter((other) => other.planet.id !== parent.planet.id)
      .map((other) => Math.abs(other.distance - parent.distance)),
  )
  return gap - Math.min(LAYOUT.orbitMargin, gap * LAYOUT.orbitFraction)
}

/** Debris bands interpolate between the existing planet positions, preserving saved travel distances. */
export const layoutPlanets = (planets: readonly Planet[], options: LayoutOptions = {}) => {
  const bodies = layoutBodies(planets, options)
  const canonical = options.fitSatellites === true ? layoutBodies(planets, {}) : []
  const anchors = bodies.map(({planet, distance, radius}) => ({
    distance,
    orbit: orbitValue(planet),
    radius,
  }))
  const belts = planets
    .filter((planet) => planet.belt !== undefined)
    .map((planet, index) => {
      const orbit = Math.sqrt(planet.belt!.inner * planet.belt!.outer)
      const outer = bodies.findIndex((entry) => (entry.planet.formation?.orbit ?? Infinity) > orbit)
      const before = bodies[Math.max(0, outer - 1)]
      const after = bodies[outer]
      const legacyDistance =
        bodies.length === 0
          ? LAYOUT.span
          : outer === 0
            ? bodies[0].distance * LAYOUT.beltInnerRatio
            : before !== undefined && after !== undefined
              ? (before.distance + after.distance) / 2
              : (bodies.at(-1)?.distance ?? LAYOUT.inner) + LAYOUT.beltOuterGap
      const distance =
        options.fitBelts === true && anchors.every((anchor) => anchor.orbit > 0)
          ? beltDistance(
              orbit,
              anchors,
              options.orbitalSpacing ?? 1,
              options.innerDistance ?? LAYOUT.inner,
            )
          : legacyDistance
      const angle = LAYOUT.angle + Math.PI / 2 + index * GOLDEN_ANGLE
      return {
        center: SYSTEM_CENTER,
        distance,
        planet,
        radius: planet.radius,
        x: SYSTEM_CENTER.x + Math.cos(angle) * distance,
        y: SYSTEM_CENTER.y + Math.sin(angle) * distance,
      }
    })
  const displayed = bodies.map((parent) => {
    const satellites = planets.filter((planet) => planet.satellite?.parent === parent.planet.id)
    return {
      ...parent,
      radius:
        options.fitSatellites === true && satellites.length > 0
          ? Math.min(parent.radius, orbitGap(parent, bodies) * LAYOUT.parentFraction)
          : parent.radius,
    }
  })
  const moons = displayed.flatMap((parent) => {
    const satellites = planets
      .filter((planet) => planet.satellite?.parent === parent.planet.id)
      .sort((left, right) => left.satellite!.orbit - right.satellite!.orbit)
    const fitted =
      options.fitSatellites === true
        ? satelliteOrbits(parent, satellites, {
            available: orbitGap(parent, displayed),
            canonicalDistance:
              canonical.find((body) => body.planet.id === parent.planet.id)?.distance ??
              parent.distance,
            multiplier: options.satelliteSpacing ?? 1,
          })
        : satellites.map((planet, index) => ({
            distance: parent.planet.radius + LAYOUT.moonOffset + index * LAYOUT.moonGap,
            planet,
            radius: planet.radius,
          }))
    const outward = Math.atan2(parent.y - SYSTEM_CENTER.y, parent.x - SYSTEM_CENTER.x)
    return fitted.map(({planet, radius, distance}, index) => {
      const angle = outward + ((index * GOLDEN_ANGLE + LAYOUT.moonAngle) % Math.PI) - Math.PI / 2
      return {
        center: {x: parent.x, y: parent.y},
        distance,
        planet,
        radius,
        x: parent.x + Math.cos(angle) * distance,
        y: parent.y + Math.sin(angle) * distance,
      }
    })
  })
  return [...displayed, ...belts, ...moons]
}
