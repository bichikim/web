import {withExtinctionFear} from './status-effects'
import {generateMothershipName} from './generation/mothership-name'
import {createBuildings} from './facilities'
import {BALANCE} from './balance'
import {installedProfessions, normalizeWorkforce} from './facility-workforce'
import {SETTINGS} from './settings/current'
const RANDOM_RANGE = 4294967296
import {CAUSES, EMPTY_RESOURCES, EMPTY_SOURCES} from './catalog'
import {
  type Cause,
  type GalaxyChoice,
  type GalaxySource,
  type GameState,
  type Planet,
  type StartSystemChoice,
  WORLD_GENERATION,
  STATE_VERSION,
} from './types'
import {INITIAL_MODULES} from './departure'
import {prepareEnergy} from './economy'
import {generateStart, resolveGalaxy} from './generation/start'
import {developmentCapacity} from './generation/development-area'
import {homeDisaster} from './planet-disaster'
import {initialCommanders} from './commanders'
export interface CreateGameOptions {
  /** Determines the reproducible world and event sequence. */
  readonly seed: number
  /** Chooses the home's disaster and initial supplies. */
  readonly cause: Cause
  /** Morphology selected for a new game; omitted resolves a reproducible random choice. */
  readonly galaxy?: GalaxyChoice
  /** Filters the generated home system; omitted keeps the unrestricted starting selection. */
  readonly startSystem?: StartSystemChoice
}
const createPlanets = (world: GalaxySource, cause: Cause, choice: StartSystemChoice) => {
  const system = generateStart(world, choice)
  const planets = system.planets.map((planet): Planet => {
    if (planet.id !== system.origin.planet) {
      return planet
    }
    const {home} = SETTINGS.initial
    const capacity = developmentCapacity(planet, world.seed, true)
    const counts = Object.fromEntries(
      Object.entries(home.facilities).map(([kind, template]) => [kind, template.count]),
    )
    const buildings = createBuildings(planet.id, counts).map((building) => {
      const template = home.facilities[building.kind]!
      return {...building, level: template.level, staff: building.staff * template.staffRatio}
    })
    const space = Math.min(
      capacity,
      Math.max(
        home.minimumSpace,
        Math.round(capacity * SETTINGS.generation.start.homeDevelopedShare),
      ),
    )
    const professions = installedProfessions(buildings)
    return normalizeWorkforce({
      ...planet,
      buildings,
      ...withExtinctionFear({}),
      colony: true,
      ...homeDisaster(planet, cause, CAUSES[cause].deadline),
      explorationRoll: {occurred: false, turn: 0},
      maxSpace: capacity,
      nextBuilding: buildings.length + 1,
      observed: planet.habitat,
      orbitalStation: true,
      population: BALANCE.initialPopulation,
      professions: {...professions, crew: home.crew + professions.crew},
      sources: {...home.sources},
      space,
      surveyed: true,
      warehouse: {
        ...home.warehouse,
        food: CAUSES[cause].initialFood,
      },
    })
  })
  return {
    candidate: system.candidate,
    origin: system.origin,
    planets: [
      planets.find((planet) => planet.id === system.origin.planet)!,
      ...planets.filter((planet) => planet.id !== system.origin.planet),
    ],
    stars: [system.star],
  }
}
export const createGame = (options: CreateGameOptions): GameState => {
  const cause = CAUSES[options.cause]
  const galaxy = resolveGalaxy(options.seed, options.galaxy)
  const universe = createPlanets(
    {galaxy, seed: options.seed},
    options.cause,
    options.startSystem ?? 'random',
  )
  const initial: GameState = {
    armor: 0,
    birthPolicy: 'maintain',
    candidate: universe.candidate,
    cargo: {...EMPTY_RESOURCES},
    cause: options.cause,
    children: 0,
    commanders: initialCommanders(options.seed, universe.origin.planet),
    construction: null,
    crafts: [],
    damaged: [],
    disabled: [],
    discoveries: [{level: 3, system: universe.origin.system, visited: true}],
    encountered: [],
    energy: 0,
    event: null,
    explorations: [],
    fleet: [],
    galaxy,
    garden: 0,
    generated: 0,
    generation: WORLD_GENERATION,
    growth: 0,
    homeDeadline: cause.deadline,
    hull: 0,
    influence: SETTINGS.initial.influence,
    lifeSupported: true,
    location: {kind: 'orbit', ...universe.origin},
    log: [
      {
        text: `${cause.name}. 고향이 소실되기까지 ${cause.deadline}턴. 인원과 보급을 준비하고 떠나야 한다.`,
        tone: 'warning',
        turn: 1,
      },
    ],
    modules: Object.fromEntries(
      Object.keys(INITIAL_MODULES).map((key) => [key, 0]),
    ) as GameState['modules'],
    mothership: {kind: 'unbuilt'},
    nextMothership: 2,
    orders: [],
    origin: universe.origin,
    paused: [],
    pausedTasks: [],
    phase: 'home',
    planets: universe.planets,
    population: 0,
    populationChange: 0,
    priority: [...SETTINGS.initial.mothership.priority],
    professions: {crew: 0, researcher: 0, worker: 0},
    random: Math.abs(Math.trunc(options.seed)) % RANDOM_RANGE,
    recoveryProgress: 0,
    research: {
      active: null,
      completed: [],
      progress: {cultivation: 0, logistics: 0, navigation: 0, recycling: 0},
    },
    routes: [],
    routeTask: null,
    sections: 0,
    seed: options.seed,
    sharedPausedTasks: [],
    shields: 0,
    shipId: 'mothership',
    shipName: generateMothershipName(options.seed, 1),
    shortage: 0,
    sources: {...EMPTY_SOURCES},
    stars: universe.stars,
    training: null,
    turn: 1,
    upgrades: [],
    upkeep: 0,
    version: STATE_VERSION,
  }
  return prepareEnergy(initial)
}
