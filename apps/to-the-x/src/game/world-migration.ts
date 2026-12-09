import {createNameGenerator} from './generation/names'
import {routeBetween} from './routes'
import {galaxyCatalog} from './generation/galaxy'
import {selectCandidate} from './generation/start'
import {generateSystem} from './generation/universe'
import {generateAsteroidBelts} from './generation/asteroid-belts'
import {createDisk} from './generation/protoplanetary-disk'
import {layoutPlanets} from './generation/layout'
import {
  ASTEROID_WORLD_GENERATION,
  COMPACT_WORLD_GENERATION,
  CORE_LIMIT_WORLD_GENERATION,
  DISCOVERY_LEVELS,
  DISK_GROWTH_WORLD_GENERATION,
  EXPLORATION_WORLD_GENERATION,
  type GalaxyShape,
  type GameState,
  GAS_GIANT_WORLD_GENERATION,
  type HomeOrigin,
  HOSTED_WORLD_GENERATION,
  LARGE_SATELLITE_WORLD_GENERATION,
  LAVA_WORLD_GENERATION,
  NAMED_WORLD_GENERATION,
  PHYSICAL_WORLD_GENERATION,
  type Planet,
  POPULATION_WORLD_GENERATION,
  RESOURCE_WORLD_GENERATION,
  SATELLITE_WORLD_GENERATION,
  type Star,
  type SystemDiscovery,
  type SystemId,
  WORLD_GENERATION,
} from './types'
const LEGACY_COUNT = 4096
const LEGACY_SYSTEMS = ['home', 'iris', 'lyra', 'charon']
const LEGACY_PLANETS: Readonly<Record<string, number>> = {
  cinder: 1,
  eden: 2,
  'home-inner': 1,
  'home-world': 2,
  'lyra-inner': 1,
  orta: 3,
  relic: 1,
  talassa: 2,
  verna: 3,
}
const LEGACY_ROUTES = new Set(['home:iris', 'iris:lyra', 'home:lyra', 'iris:charon'])
export interface LegacyWorldState extends Omit<
  GameState,
  'generation' | 'galaxy' | 'origin' | 'candidate' | 'stars' | 'discoveries'
> {
  readonly galaxy?: GalaxyShape
  readonly generation?:
    | 1
    | 2
    | typeof NAMED_WORLD_GENERATION
    | typeof RESOURCE_WORLD_GENERATION
    | typeof EXPLORATION_WORLD_GENERATION
    | typeof ASTEROID_WORLD_GENERATION
    | typeof PHYSICAL_WORLD_GENERATION
    | typeof POPULATION_WORLD_GENERATION
    | typeof LAVA_WORLD_GENERATION
    | typeof CORE_LIMIT_WORLD_GENERATION
    | typeof DISK_GROWTH_WORLD_GENERATION
    | typeof HOSTED_WORLD_GENERATION
    | typeof COMPACT_WORLD_GENERATION
    | typeof GAS_GIANT_WORLD_GENERATION
    | typeof LARGE_SATELLITE_WORLD_GENERATION
    | typeof SATELLITE_WORLD_GENERATION
    | typeof WORLD_GENERATION
  readonly origin?: HomeOrigin
  readonly candidate?: SystemId
  readonly stars?: readonly Star[]
  readonly discoveries?: readonly SystemDiscovery[]
}
export const isLegacySystem = (id: string) => LEGACY_SYSTEMS.includes(id)
const migratePlanet = (planet: Planet, seed: number, system: SystemId, id: string): Planet => {
  return {
    ...planet,
    buildings: planet.buildings.map((building) => ({
      ...building,
      id: building.id.startsWith(`${planet.id}:`)
        ? `${id}${building.id.slice(planet.id.length)}`
        : building.id,
    })),
    id,
    name:
      isLegacySystem(planet.system) || /^항성 \d+ \d+$/u.test(planet.name)
        ? createNameGenerator(seed, `planets:${system}`)(Number(id.slice(system.length + 1)) - 1)
        : planet.name,
    system,
  }
}
const savedOrigin = (state: LegacyWorldState) => {
  if (state.origin !== undefined) {
    return state.origin
  }
  const home =
    state.planets.find((planet) => planet.id === 'home-world') ??
    state.planets.find((planet) => planet.colony) ??
    state.planets[0]
  return {planet: home.id, system: home.system}
}
const generateLegacyBelts = (seed: number, star: Star, local: readonly Planet[]) => {
  const known = new Set(local.map((planet) => planet.id))
  const spent = local.reduce(
    (sum, planet) =>
      sum + (planet.belt?.mass ?? planet.formation?.coreMass ?? planet.formation?.mass ?? 0),
    0,
  )
  const remaining = Math.max(0, createDisk(seed, star).solids - spent)
  const missing = generateAsteroidBelts(seed, star, local, remaining).filter(
    (planet) => !known.has(planet.id),
  )
  return layoutPlanets([...local, ...missing])
    .filter(({planet}) => missing.includes(planet))
    .map(({planet, x, y}) => ({...planet, x, y}))
}

/** Converts old named coordinates and object references while preserving resources and earned progress. */
export const migrateWorld = (state: LegacyWorldState): GameState => {
  const world = {galaxy: state.galaxy ?? 'legacy', seed: state.seed}
  const catalog = galaxyCatalog(world)
  const systemId = (id: string) => {
    const index = LEGACY_SYSTEMS.indexOf(id)
    return index < 0 ? id : catalog.systems[LEGACY_COUNT - LEGACY_SYSTEMS.length + index].id
  }
  const renamed = new Map(
    state.planets.map((planet, index) => {
      const ordinal = LEGACY_PLANETS[planet.id] ?? Number(planet.id.slice(planet.system.length + 1))
      return [
        planet.id,
        isLegacySystem(planet.system)
          ? `${systemId(planet.system)}-${Number.isInteger(ordinal) && ordinal > 0 ? ordinal : index + 1}`
          : planet.id,
      ]
    }),
  )
  const planetId = (id: string) => renamed.get(id) ?? id
  const previous = savedOrigin(state)
  const origin = {planet: planetId(previous.planet), system: systemId(previous.system)}
  const planets = state.planets.map((planet) => {
    const migrated = migratePlanet(planet, state.seed, systemId(planet.system), planetId(planet.id))
    return planet.satellite === undefined
      ? migrated
      : {...migrated, satellite: {...planet.satellite, parent: planetId(planet.satellite.parent)}}
  })
  const systems = [
    ...new Set([
      ...planets.map((planet) => planet.system),
      ...(state.stars ?? []).map((star) => systemId(star.system)),
    ]),
  ]
  const generated =
    state.generation === undefined || state.stars === undefined
      ? systems.map((system) => generateSystem(state.seed, system))
      : []
  const existing = new Set(planets.map((planet) => planet.id))
  const discoveries =
    state.discoveries?.map((entry) => ({...entry, system: systemId(entry.system)})) ??
    systems.map(
      (system): SystemDiscovery => ({
        level: planets.some((planet) => planet.system === system)
          ? DISCOVERY_LEVELS.environment
          : DISCOVERY_LEVELS.star,
        system,
        visited:
          system === origin.system ||
          state.encountered.some((id) => systemId(id) === system) ||
          (state.location.kind !== 'warp' && systemId(state.location.system) === system),
      }),
    )
  const location =
    state.location.kind === 'warp'
      ? {...state.location, from: systemId(state.location.from), to: systemId(state.location.to)}
      : state.location.kind === 'cruise'
        ? {
            ...state.location,
            from: planetId(state.location.from),
            system: systemId(state.location.system),
            target: planetId(state.location.target),
          }
        : {
            ...state.location,
            planet: planetId(state.location.planet),
            system: systemId(state.location.system),
          }
  const routes = state.routes
    .filter((route) => {
      const source = state.location.kind === 'warp' ? state.location.from : state.location.system
      const fixed =
        LEGACY_ROUTES.has(`${route.from}:${route.to}`) ||
        LEGACY_ROUTES.has(`${route.to}:${route.from}`)
      const active =
        (state.routeTask !== null &&
          [route.from, route.to].includes(source) &&
          [route.from, route.to].includes(state.routeTask.target)) ||
        (state.location.kind === 'warp' &&
          [route.from, route.to].includes(state.location.from) &&
          [route.from, route.to].includes(state.location.to))
      return !fixed || route.progress > 0 || active
    })
    .map((route) => {
      const from = systemId(route.from)
      const to = systemId(route.to)
      if (!isLegacySystem(route.from) && !isLegacySystem(route.to)) {
        return route
      }
      const {required} = routeBetween({...world, routes: []}, from, to)!
      return {
        ...route,
        from,
        progress: route.progress >= route.required ? required : Math.min(required, route.progress),
        required,
        to,
      }
    })
  const stars =
    state.stars?.map((star) => ({...star, system: systemId(star.system)})) ??
    generated.map((system) => system.star)
  const retained = [
    ...planets,
    ...(state.generation === undefined
      ? generated
          .flatMap((system) => system.planets)
          .filter((planet) => planet.satellite === undefined && !existing.has(planet.id))
      : []),
  ]
  const belts =
    (state.generation ?? 0) >= ASTEROID_WORLD_GENERATION
      ? []
      : stars.flatMap((star) => {
          const local = retained.filter((planet) => planet.system === star.system)
          return generateLegacyBelts(state.seed, star, local)
        })
  return {
    ...state,
    candidate:
      state.candidate === undefined
        ? selectCandidate(world, origin.system)
        : systemId(state.candidate),
    crafts: state.crafts.map((craft) => ({
      ...craft,
      planet: craft.planet === null ? null : planetId(craft.planet),
    })),
    discoveries,
    encountered: state.encountered.map(systemId),
    galaxy: world.galaxy,
    generation: WORLD_GENERATION,
    location,
    origin,
    planets: [...retained, ...belts].map((planet) =>
      planet.id === origin.planet &&
      planet.destroyAtTurn === undefined &&
      planet.disaster?.kind !== 'collapse'
        ? {...planet, destroyAtTurn: state.homeDeadline}
        : planet,
    ),
    routes,
    routeTask:
      state.routeTask === null
        ? null
        : {...state.routeTask, target: systemId(state.routeTask.target)},
    stars,
  }
}
