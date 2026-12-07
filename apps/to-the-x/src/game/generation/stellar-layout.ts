import type {StellarObject} from '../stellar-objects'
import {type LayoutOptions, layoutPlanets, SYSTEM_CENTER} from './layout'
import type {Planet, Star} from '../types'
import {sharedStellarLayout} from './shared-stellar-layout'
const GLYPH = {
  clearance: 48,
  companionRadius: 12,
  distanceCompression: 0.35,
  innerOrbit: 56,
  primaryRadius: 26,
  tripleCount: 3,
}
export interface StellarLayoutSource {
  /** World seed for repeatable display phases; omitted legacy callers use zero. */
  readonly seed?: number
  /** Known bodies; omission produces a star-only diagram. */
  readonly planets?: readonly Planet[]
  /** Known stellar components; omission preserves a centre-only planet layout. */
  readonly stars?: readonly Star[]
}
export interface StellarOrbit {
  /** Ellipse orientation in radians; omitted legacy diagrams are horizontal. */
  readonly rotation?: number
  readonly x: number
  readonly y: number
  readonly semiMajor: number
  readonly semiMinor: number
}
export interface StellarGlyph {
  readonly body: StellarObject
  readonly x: number
  readonly y: number
  readonly radius: number
  /** Inner-pair geometry used for placement; stellar trajectory lines are not displayed. */
  readonly orbit?: StellarOrbit
}
interface OrbitFrame {
  /** Focus in the current chart frame. */
  readonly focus: {readonly x: number; readonly y: number}
  /** Display semimajor axis, in chart units. */
  readonly semiMajor: number
  /** Stored physical eccentricity; zero draws a circle. */
  readonly eccentricity: number
  /** Fixed apsidal orientation; the glyph is shown at apoapsis. */
  readonly direction: 1 | -1
}
const orbitalGlyph = (body: StellarObject, frame: OrbitFrame): StellarGlyph => {
  const {focus, semiMajor, eccentricity, direction} = frame
  const x = focus.x + direction * semiMajor * eccentricity
  return {
    body,
    orbit: {semiMajor, semiMinor: semiMajor * Math.sqrt(1 - eccentricity ** 2), x, y: focus.y},
    radius: GLYPH.companionRadius,
    x: x + direction * semiMajor,
    y: focus.y,
  }
}
const barycentre = (glyphs: readonly StellarGlyph[]) => {
  const total = glyphs.reduce((mass, glyph) => mass + glyph.body.mass, 0)
  return {
    x: glyphs.reduce((sum, glyph) => sum + glyph.x * glyph.body.mass, 0) / total,
    y: glyphs.reduce((sum, glyph) => sum + glyph.y * glyph.body.mass, 0) / total,
  }
}
const planetaryExtent = (positions: ReturnType<typeof layoutPlanets>) =>
  Math.max(
    0,
    ...positions.map(
      (position) =>
        Math.hypot(position.center.x - SYSTEM_CENTER.x, position.center.y - SYSTEM_CENTER.y) +
        position.distance +
        position.radius,
    ),
  )
interface OuterSpace {
  /** Outermost physical orbit of the inner system, in AU. */
  readonly physicalOuter: number
  /** Companion-centred planetary geometry before translation. */
  readonly hosted: ReturnType<typeof layoutPlanets>
}
const outerGlyph = (
  body: StellarObject,
  glyphs: readonly StellarGlyph[],
  envelope: number,
  space: OuterSpace,
): StellarGlyph => {
  const {physicalOuter, hosted} = space
  const focus = barycentre(glyphs)
  const extent = Math.max(
    envelope + Math.hypot(focus.x - SYSTEM_CENTER.x, focus.y - SYSTEM_CENTER.y),
    ...glyphs.map((glyph) => Math.hypot(glyph.x - focus.x, glyph.y - focus.y) + glyph.radius),
  )
  const innerAU = Math.max(physicalOuter, ...glyphs.map((glyph) => glyph.body.orbit ?? 0))
  const eccentricity = body.eccentricity ?? 0
  const nearest = body.orbit! * (1 - eccentricity)
  const ratio = innerAU > 0 ? nearest / innerAU : 1
  const own = planetaryExtent(hosted)
  const closest =
    (extent + own + GLYPH.clearance) *
    (1 + GLYPH.distanceCompression * Math.log1p(Math.max(0, ratio - 1)))
  const position = orbitalGlyph(body, {
    direction: glyphs.length % 2 === 0 ? -1 : 1,
    eccentricity,
    focus,
    semiMajor: closest / (1 - eccentricity),
  })
  return {body, radius: position.radius, x: position.x, y: position.y}
}
/** Uses the saved planetary host mass to select a primary-centred or inner-pair barycentric frame. */
export const stellarLayout = (
  state: StellarLayoutSource,
  system: string,
  options: LayoutOptions = {},
): readonly StellarGlyph[] => {
  const star = state.stars?.find((entry) => entry.system === system)
  const objects: readonly StellarObject[] =
    star === undefined
      ? []
      : [
          {...star, id: `star:${system}`, name: '', system},
          ...(star.companions ?? []).map((body) => ({...body, system})),
        ]
  const [primary, companion] = objects
  if (primary === undefined) {
    return []
  }
  const planets = state.planets?.filter((planet) => planet.system === system) ?? []
  const main = planets.filter((planet) => planet.host === undefined || planet.host === primary.id)
  const positions = layoutPlanets(main, options)
  if (star?.planetaryOrbit === 'circumtriple' && objects.length === GLYPH.tripleCount) {
    return sharedStellarLayout([primary, objects[1], objects[2]], positions, state.seed ?? 0)
  }
  const bodies = main.filter(
    (planet) => planet.belt === undefined && planet.satellite === undefined,
  )
  const pair =
    companion !== undefined &&
    !planets.some((planet) => planet.host !== undefined) &&
    (bodies.length === 0 ||
      bodies.some((planet) => (planet.formation?.hostMass ?? primary.mass) > primary.mass))
  const initial: readonly StellarGlyph[] = pair
    ? sharedStellarLayout([primary, companion], positions, state.seed ?? 0)
    : [{body: primary, radius: GLYPH.primaryRadius, ...SYSTEM_CENTER}]
  const envelope = Math.max(options.innerDistance ?? GLYPH.innerOrbit, planetaryExtent(positions))
  const physicalOuter = Math.max(
    0,
    ...bodies.map((planet) => planet.formation?.orbit ?? 0),
    ...main.map((planet) => planet.belt?.outer ?? 0),
  )
  return objects.slice(initial.length).reduce<readonly StellarGlyph[]>((glyphs, body) => {
    const hosted = layoutPlanets(
      planets.filter((planet) => planet.host === body.id),
      options,
    )
    const occupied = Math.max(
      envelope,
      ...glyphs.map((glyph) => {
        const around = layoutPlanets(
          planets.filter((planet) => planet.host === glyph.body.id),
          options,
        )
        return (
          Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) +
          Math.max(glyph.radius, planetaryExtent(around))
        )
      }),
    )
    return [...glyphs, outerGlyph(body, glyphs, occupied, {hosted, physicalOuter})]
  }, initial)
}
