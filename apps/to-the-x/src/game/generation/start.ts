import {
  BUILDABLE_FACILITIES,
  GALAXY_KINDS,
  type GalaxyChoice,
  type GalaxyKind,
  type GalaxySource,
  type HomeOrigin,
  type Planet,
  type StartSystemChoice,
  type SystemId,
} from '../types'
import {galaxyCatalog, systemDistance} from './galaxy'
import {createRandom} from './random'
import {generateSystem} from './universe'
import {findSurvivalDestinations} from './find-survival-destination'
import {survivalPathCount} from './survival-path-count'
import {naturalFoodChange} from '../natural-food-change'
import {lifeDemand} from '../facilities'
import {BALANCE} from '../balance'
import {startSystemKind} from './start-system'
import {SETTINGS} from '../settings/current'
import {FACILITIES} from '../catalog'
import {developmentCapacity} from './development-area'
import {generateSystemStar} from './system-star'
interface GeneratedStart extends ReturnType<typeof generateSystem> {
  readonly origin: HomeOrigin
  readonly candidate: SystemId
}
const STARTS = new WeakMap<
  ReturnType<typeof galaxyCatalog>,
  Map<StartSystemChoice, GeneratedStart>
>()
const STARTING_FOOTPRINT = BUILDABLE_FACILITIES.reduce(
  (space, id) => space + FACILITIES[id].space * (SETTINGS.initial.home.facilities[id]?.count ?? 0),
  0,
)
const HOME_MINIMUM_SPACE = Math.max(STARTING_FOOTPRINT, SETTINGS.generation.start.minimumSpace)
const COLONY_PERCENT = Math.round(SETTINGS.settlement.colonyHabitat * BALANCE.percent)
const START_DISK_ATTEMPTS = 64
const DISK_SEED_RANGE = 4294967296
/** Assigns an unverified initial destination from the same coordinate catalog. */
export const selectCandidate = (world: GalaxySource, origin: SystemId): SystemId => {
  const random = createRandom(world.seed, 'candidate')
  const systems = galaxyCatalog(world).systems.filter((system) => system.id !== origin)
  const distant = systems.filter(
    (system) =>
      systemDistance(world, origin, system.id) >= SETTINGS.generation.start.candidateDistance,
  )
  const candidates = distant.length > 0 ? distant : systems
  return candidates[Math.floor(random() * candidates.length)].id
}
const suitableHome = (
  generated: ReturnType<typeof generateSystem>,
  seed: number,
  choice: StartSystemChoice,
): Planet | undefined => {
  const promising = generated.planets.filter(
    ({habitat}) => Math.round(habitat * BALANCE.percent) >= COLONY_PERCENT,
  )
  const [home] = promising
  return promising.length === 1 &&
    home.formation?.kind === 'rocky' &&
    home.habitat >= SETTINGS.generation.start.minimumHabitat &&
    naturalFoodChange(home) >= lifeDemand(BALANCE.initialPopulation) &&
    developmentCapacity(home, seed) >= HOME_MINIMUM_SPACE &&
    (choice === 'random' || startSystemKind(generated.star, home) === choice)
    ? home
    : undefined
}

const searchStart = (
  world: GalaxySource,
  choice: StartSystemChoice,
  generate: (system: SystemId) => ReturnType<typeof generateSystem> | undefined,
) => {
  const catalog = galaxyCatalog(world)
  const random = createRandom(world.seed, 'origin')
  const first = Math.floor(random() * catalog.systems.length)
  const required = survivalPathCount(world.seed)
  let fallback: GeneratedStart | undefined
  let available = 0
  for (let offset = 0; offset < catalog.systems.length; offset += 1) {
    const marker = catalog.systems[(first + offset) % catalog.systems.length]
    const generated = generate(marker.id)
    const planet = generated === undefined ? undefined : suitableHome(generated, world.seed, choice)
    if (generated !== undefined && planet !== undefined) {
      const destinations = findSurvivalDestinations(world, marker.id, required)
      if (destinations.length > available) {
        const origin: HomeOrigin = {planet: planet.id, system: marker.id}
        fallback = {...generated, candidate: selectCandidate(world, marker.id), origin}
        available = destinations.length
      }
      if (destinations.length >= required) {
        return fallback
      }
    }
  }
  return fallback
}

const searchMultipleStarStart = (world: GalaxySource, choice: 'close-binary' | 'triple') => {
  const stars = galaxyCatalog(world).systems.map(({id}) => generateSystemStar(world.seed, id))
  const matching = new Map(
    stars
      .filter((star) =>
        choice === 'triple'
          ? star.planetaryOrbit === 'circumtriple'
          : star.companions?.length === 1,
      )
      .map((star) => [star.system, star]),
  )
  const search = (formationSeed?: number) =>
    searchStart(world, choice, (system) => {
      const star = matching.get(system)
      return star === undefined
        ? undefined
        : generateSystem(world.seed, system, {...star, formationSeed})
    })
  let start = search()
  const nextDiskSeed = createRandom(world.seed, 'starting-disk')
  for (let attempt = 0; start === undefined && attempt < START_DISK_ATTEMPTS; attempt += 1) {
    start = search(Math.floor(nextDiskSeed() * DISK_SEED_RANGE))
  }
  return start
}

/** Selects a unique suitable home with at least one reachable survival destination. */
export const generateStart = (world: GalaxySource, choice: StartSystemChoice = 'random') => {
  const catalog = galaxyCatalog(world)
  const starts = STARTS.get(catalog) ?? new Map<StartSystemChoice, GeneratedStart>()
  STARTS.set(catalog, starts)
  const cached = starts.get(choice)
  if (cached !== undefined) {
    return structuredClone(cached)
  }
  const start =
    choice === 'triple' || choice === 'close-binary'
      ? searchMultipleStarStart(world, choice)
      : searchStart(world, choice, (system) => generateSystem(world.seed, system))
  if (start !== undefined) {
    starts.set(choice, structuredClone(start))
    return start
  }
  throw new Error('생성된 은하에서 출발 가능한 행성을 찾지 못했습니다.')
}

/** Resolves once at game creation so a saved random choice never changes shape. */
export const resolveGalaxy = (seed: number, choice: GalaxyChoice = 'random'): GalaxyKind => {
  if (choice !== 'random') {
    return choice
  }
  const shapes = GALAXY_KINDS
  return shapes[Math.floor(createRandom(seed, 'morphology')() * shapes.length)]
}
