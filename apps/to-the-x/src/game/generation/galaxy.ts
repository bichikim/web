import {createDistribution} from './distribution'
import type {GalaxySource, SystemId, SystemMarker} from '../types'
import {createRandom} from './random'
import {createNameGenerator} from './names'
import {GALAXY_FRAME} from './layout'
import {distanceScale} from './distance-scale'
export {GALAXY_FRAME} from './layout'
export const GALAXY_COUNT = 65536
const CACHE_SIZE = 4
const CELL_SIZE = 16
const SEARCH_STEPS = 9
const SEARCH_INITIAL = 4
const ID_RADIX = 36
const SEARCH_RADII = Array.from({length: SEARCH_STEPS}, (_, index) => SEARCH_INITIAL * 2 ** index)
const SHAPE = {
  arms: 4,
  bulge: 0.15,
  bulgeRadius: 0.18,
  center: 0.5,
  radius: 0.46,
  scatter: 0.7,
  winding: 8,
}
export interface GalaxyBounds {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}
export interface GalaxyCatalog {
  /** Physical scale for this deterministic catalog; gameplay distances are returned in light-years. */
  readonly lightYearsPerUnit: number
  readonly systems: readonly SystemMarker[]
  readonly byId: ReadonlyMap<SystemId, SystemMarker>
  /** Returns the closest coordinate in map units, optionally within a fixed radius. */
  readonly nearest: (
    x: number,
    y: number,
    radius?: number,
    excluded?: SystemId,
  ) => SystemMarker | undefined
  readonly visible: (bounds: GalaxyBounds) => readonly SystemMarker[]
}
const cache = new Map<string, GalaxyCatalog>()
const legacyMarkers = (seed: number): readonly SystemMarker[] => {
  const random = createRandom(seed, 'galaxy:2')
  const name = createNameGenerator(seed, 'stars')
  const markers = Array.from({length: GALAXY_COUNT}, (_, index): SystemMarker => {
    const bulge = random() < SHAPE.bulge
    const radius = bulge ? random() ** 2 * SHAPE.bulgeRadius : Math.sqrt(random()) * SHAPE.radius
    const angle = bulge
      ? random() * Math.PI * 2
      : ((index % SHAPE.arms) / SHAPE.arms) * Math.PI * 2 +
        radius * SHAPE.winding +
        (random() - SHAPE.center) * SHAPE.scatter
    return {
      id: `s-${index.toString(ID_RADIX)}`,
      name: name(index),
      x: SHAPE.center + Math.cos(angle) * radius,
      y: SHAPE.center + Math.sin(angle) * radius,
    }
  })
  return markers
}
const generateMarkers = (world: GalaxySource): readonly SystemMarker[] => {
  if (world.galaxy === 'legacy') {
    return legacyMarkers(world.seed)
  }
  const position = createDistribution(world)
  const name = createNameGenerator(world.seed, 'stars')
  return Array.from({length: GALAXY_COUNT}, (_, index) => ({
    ...position(),
    id: `s-${index.toString(ID_RADIX)}`,
    name: name(index),
  }))
}
const indexMarkers = (systems: readonly SystemMarker[]): GalaxyCatalog => {
  const buckets = new Map<string, SystemMarker[]>()
  for (const system of systems) {
    const column = Math.floor((system.x * GALAXY_FRAME.width) / CELL_SIZE)
    const row = Math.floor((system.y * GALAXY_FRAME.height) / CELL_SIZE)
    const key = `${column}:${row}`
    const bucket = buckets.get(key) ?? []
    bucket.push(system)
    buckets.set(key, bucket)
  }
  const within = (x: number, y: number, radius: number, excluded?: SystemId) => {
    let closest: SystemMarker | undefined
    let distance = radius
    for (
      let column = Math.floor((x - radius) / CELL_SIZE);
      column <= Math.floor((x + radius) / CELL_SIZE);
      column += 1
    ) {
      for (
        let row = Math.floor((y - radius) / CELL_SIZE);
        row <= Math.floor((y + radius) / CELL_SIZE);
        row += 1
      ) {
        for (const system of buckets.get(`${column}:${row}`) ?? []) {
          const delta = Math.hypot(
            system.x * GALAXY_FRAME.width - x,
            system.y * GALAXY_FRAME.height - y,
          )
          if (system.id !== excluded && delta <= distance) {
            closest = system
            distance = delta
          }
        }
      }
    }
    return closest
  }
  const nearest: GalaxyCatalog['nearest'] = (x, y, radius, excluded) => {
    if (radius !== undefined) {
      return within(x, y, radius, excluded)
    }
    for (const reach of SEARCH_RADII) {
      const found = within(x, y, reach, excluded)
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }
  return {
    byId: new Map(systems.map((system) => [system.id, system])),
    lightYearsPerUnit: distanceScale({nearest, systems}),
    nearest,
    systems,
    visible: (bounds) => {
      const found: SystemMarker[] = []
      for (
        let column = Math.floor(bounds.left / CELL_SIZE);
        column <= Math.floor(bounds.right / CELL_SIZE);
        column += 1
      ) {
        for (
          let row = Math.floor(bounds.top / CELL_SIZE);
          row <= Math.floor(bounds.bottom / CELL_SIZE);
          row += 1
        ) {
          for (const marker of buckets.get(`${column}:${row}`) ?? []) {
            const x = marker.x * GALAXY_FRAME.width
            const y = marker.y * GALAXY_FRAME.height
            if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
              found.push(marker)
            }
          }
        }
      }
      return found
    },
  }
}
/** Cached lightweight coordinates; no physical system generation occurs here. */
export const galaxyCatalog = (world: GalaxySource): GalaxyCatalog => {
  const key = `${world.seed}:${world.galaxy}`
  const existing = cache.get(key)
  if (existing !== undefined) {
    return existing
  }
  const catalog = indexMarkers(generateMarkers(world))
  if (cache.size >= CACHE_SIZE) {
    cache.delete(cache.keys().next().value!)
  }
  cache.set(key, catalog)
  return catalog
}
/** Canonical interstellar distance in light-years, independent of the camera or viewport. */
export const systemDistance = (world: GalaxySource, from: SystemId, to: SystemId) => {
  const catalog = galaxyCatalog(world)
  const origin = catalog.byId.get(from)
  const target = catalog.byId.get(to)
  return origin === undefined || target === undefined
    ? Number.POSITIVE_INFINITY
    : catalog.lightYearsPerUnit *
        Math.hypot(
          (origin.x - target.x) * GALAXY_FRAME.width,
          (origin.y - target.y) * GALAXY_FRAME.height,
        )
}
