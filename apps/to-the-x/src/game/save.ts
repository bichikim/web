import type {JourneyClock} from './journey-time'
import {standaloneCruiseState} from './standalone-cruise'
import {savedGroundWork} from './save-ground-work'
import {savedFacilityKind} from './save-facility-kind'
import {applyColonyRecycling} from './colony-recycling'
import {applyResearch} from './apply-research'
import {savedStar} from './save-stars'
import {savedDisaster} from './save-disaster'
import {savedFormation} from './save-formation'
import {reconcileCommanders} from './commanders'
import {savedCommanders} from './save-commanders'
import {restoreHomeDisaster} from './planet-disaster'
import {restoreOrbitalStations} from './orbital-station'
import {validSavedHosts} from './save-hosts'
import {
  COLONY_DEVELOPMENT_STATE_VERSION,
  PRODUCTION_STATE_VERSION,
  savedStateVersion,
} from './save-versions'
import {restoreHomeEffects} from './status-effects'
import {SAVED_WORLD_GENERATIONS} from './world-generations'
import {isRetiredTrainingTask, restoreTaskPauses} from './restore-task-pauses'
import {isSharedTask} from './is-shared-task'
import {MOTHERSHIP_FIELDS} from './mothership-fleet'
import {savedExploration} from './save-exploration'
import {savedResources, savedSources} from './save-resources'
import {migrateProduction, removeConstructionYards} from './migrate-production'
import {restoreColonyDevelopment, restoreHomeDevelopment} from './generation/development-area'
import {createBuildings, FACILITY_RULES} from './facilities'
import {EMPTY_SOURCES, FACILITIES} from './catalog'
import {installedProfessions, normalizeWorkforce} from './facility-workforce'
import {legacyProfessions} from './crew-professions'
import {
  ASTEROID_WORLD_GENERATION,
  type Building,
  CORE_LIMIT_WORLD_GENERATION,
  DISCOVERY_LEVELS,
  EXPLORATION_WORLD_GENERATION,
  type GameState,
  GAS_GIANT_WORLD_GENERATION,
  LARGE_SATELLITE_WORLD_GENERATION,
  LAVA_WORLD_GENERATION,
  MODULE_IDS,
  NAMED_WORLD_GENERATION,
  PHYSICAL_WORLD_GENERATION,
  POPULATION_WORLD_GENERATION,
  PRODUCTION_MODULES,
  PROFESSION_IDS,
  RESOURCE_IDS,
  RESOURCE_WORLD_GENERATION,
  SATELLITE_WORLD_GENERATION,
  SOURCE_IDS,
  STATE_VERSION,
  WORLD_GENERATION,
} from './types'
const MAX_LOG_ENTRIES = 80
const MAX_TASK_IDENTIFIER = 200
const MAX_PAUSED_TASKS = 1000
const MAX_PLANETS = 32768
const RETIRED_FACILITY_PERSONNEL = 10
import {SETTINGS} from './settings/current'
import {BALANCE} from './balance'
import {galaxyCatalog, GALAXY_COUNT} from './generation/galaxy'
import {isLegacySystem, migrateWorld} from './world-migration'
const MAX_ECCENTRICITY = 0.99
import {z} from 'zod'
import {savedLocation, savedStatusEffects} from './save-location'
const count = z.number().finite().nonnegative()
const integer = count.int()
const system = z.string().min(1)
const populationSource = z
  .enum(['population', ...PROFESSION_IDS, 'builder'])
  .transform((source) => (source === 'builder' ? ('population' as const) : source))
const professions = z
  .object({builder: count.optional(), crew: count, researcher: count, worker: count})
  .transform(({builder, ...current}) => ({...current, legacyBuilders: builder ?? 0}))
const job = z.enum([...SOURCE_IDS, 'fuel', 'water', 'rare', 'survey']).transform((value) => {
  switch (value) {
    case 'fuel':
      return 'energy-source' as const
    case 'water':
      return 'food' as const
    case 'rare':
      return null
    default:
      return value
  }
})
const module = z.enum(MODULE_IDS)
const savedModules = z.partialRecord(module, integer)
const restoreModules = (modules: z.infer<typeof savedModules>, ready: boolean) =>
  ({
    ...Object.fromEntries(MODULE_IDS.map((id) => [id, 0])),
    ...modules,
    'construction-yard': 0,
    exploration: modules.exploration ?? (modules.observatory ? 1 : 0),
    // Older ships could warp without a separate module.
    warp: modules.warp ?? Number(ready),
  }) as Record<(typeof MODULE_IDS)[number], number>
const research = z.enum(['recycling', 'cultivation', 'navigation', 'logistics'])
const planet = z
  .object({
    belt: z
      .object({inner: count.positive(), mass: count.positive().optional(), outer: count.positive()})
      .refine((belt) => belt.outer > belt.inner)
      .optional(),
    buildings: z
      .array(
        z.object({
          enabled: z.boolean(),
          id: z.string().min(1),
          kind: z.enum([...savedFacilityKind.options, 'habitat', 'academy', 'construction']),
          level: integer.min(1).max(FACILITY_RULES.maxLevel),
          staff: count.optional(),
        }),
      )
      .optional(),
    colony: z.boolean(),
    color: z.string().regex(/^#[0-9a-f]{6}$/iu),
    deposits: savedSources,
    destroyAtTurn: integer.optional(),
    disaster: savedDisaster.optional(),
    drones: z.enum(['sleeping', 'awake', 'none']),
    ecological: z.boolean(),
    explorationChance: count.max(1).optional(),
    explorationRoll: z.object({occurred: z.boolean(), turn: integer}).optional(),
    facilities: z.object({extractor: integer, farm: integer, generator: integer}).optional(),
    formation: savedFormation.nullable().default(null),
    groundConstruction: savedGroundWork(MAX_TASK_IDENTIFIER),
    habitat: count.positive().max(1),
    host: z.string().min(1).optional(),
    id: z.string(),
    maxSpace: integer,
    name: z.string(),
    naturalFood: z
      .object({capacity: count, minimum: count})
      .refine((value) => value.minimum <= value.capacity)
      .optional(),
    nextBuilding: integer.positive().optional(),
    observed: count.max(1),
    orbitalStation: z.literal(true).optional(),
    population: integer,
    professions: professions.optional(),
    radius: count,
    regeneration: count,
    satellite: z
      .object({
        eccentricity: count.max(MAX_ECCENTRICITY),
        orbit: count.positive(),
        origin: z.enum(['regular', 'impact']),
        parent: z.string().min(1),
        period: count.positive(),
      })
      .optional(),
    sources: savedSources.default(EMPTY_SOURCES),
    space: integer,
    statusEffects: savedStatusEffects,
    surveyed: z.boolean(),
    system,
    upgrades: z.array(research),
    warehouse: savedResources,
    x: z.number().finite(),
    y: z.number().finite(),
    years: integer,
  })
  .transform((value) => {
    const {facilities, buildings, nextBuilding, ...planet} = value
    const saved =
      buildings ??
      createBuildings(value.id, {
        farm: (facilities?.farm ?? 0) + (facilities?.extractor ?? 0),
        generator: facilities?.generator,
      })
    const installed = saved.flatMap((building): Building[] => {
      const kind =
        building.kind === 'refinery'
          ? 'generator'
          : building.kind === 'extractor'
            ? 'farm'
            : building.kind
      return kind === 'habitat' ||
        kind === 'academy' ||
        kind === 'construction' ||
        kind === 'construction-yard' ||
        kind === 'recycler' ||
        kind === 'regenerator'
        ? []
        : [{...building, kind, staff: building.staff ?? FACILITIES[kind].personnel}]
    })
    const retiredStaff = (
      kind:
        | 'habitat'
        | 'academy'
        | 'construction'
        | 'construction-yard'
        | 'recycler'
        | 'regenerator',
    ) => {
      const personnel =
        kind === 'construction-yard' ? FACILITIES[kind].personnel : RETIRED_FACILITY_PERSONNEL
      return saved.reduce(
        (sum, building) => sum + (building.kind === kind ? (building.staff ?? personnel) : 0),
        0,
      )
    }
    const constructionWorkers = Math.max(
      0,
      retiredStaff('construction') - (value.professions?.legacyBuilders ?? 0),
    )
    return {
      ...planet,
      ...(planet.explorationRoll !== undefined || planet.surveyed
        ? {explorationRoll: planet.explorationRoll ?? {occurred: false, turn: 0}}
        : {}),
      buildings: installed,
      nextBuilding: nextBuilding ?? saved.length + 1,
      professions:
        value.professions === undefined
          ? installedProfessions(installed)
          : {
              crew: Math.max(0, value.professions.crew - retiredStaff('academy')),
              researcher: value.professions.researcher,
              worker: Math.max(
                0,
                value.professions.worker -
                  constructionWorkers -
                  retiredStaff('habitat') -
                  retiredStaff('construction-yard') -
                  retiredStaff('recycler') -
                  retiredStaff('regenerator'),
              ),
            },
      upgrades: saved.some(({kind}) => kind === 'recycler')
        ? applyColonyRecycling(planet).upgrades
        : planet.upgrades,
    }
  })
  .refine(
    (planet) =>
      new Set(planet.buildings.map((building) => building.id)).size === planet.buildings.length &&
      planet.buildings.every(
        (building) =>
          !building.id.startsWith(`${planet.id}:build:`) ||
          Number(building.id.slice(`${planet.id}:build:`.length)) < planet.nextBuilding,
      ),
  )
// Saves are made at turn boundaries; queued commands are deliberately excluded.
const rawSchema = z.object({
  armor: count.max(BALANCE.shipMaxHealth),
  birthPolicy: z.enum(['maintain', 'grow']),
  candidate: system.optional(),
  cargo: savedResources,
  cause: z.enum(['flare', 'collapse', 'war']),
  children: integer,
  commanders: savedCommanders.optional(),
  construction: z
    .object({
      module: z.enum([...module.options, 'section', 'scout', 'miner']),
      progress: count,
      required: count.positive(),
    })
    .nullable(),
  constructionJobs: z
    .array(
      z.object({
        id: z.string().min(1).max(MAX_TASK_IDENTIFIER),
        module: z.enum([...module.options, 'section', 'scout', 'miner', 'mothership']),
        progress: count,
        required: count.positive(),
        slot: integer,
        upgrade: integer.optional(),
      }),
    )
    .optional(),
  crafts: z
    .array(
      z.object({
        allocation: count,
        energy: count,
        hold: savedResources,
        hull: count,
        id: z.string(),
        job: job.nullable(),
        name: z.string(),
        planet: z.string().nullable(),
        remaining: integer,
        role: z.enum(['scout', 'miner']),
        status: z.enum(['docked', 'outbound', 'working', 'returning', 'abandoned']),
        sustainable: z.boolean(),
      }),
    )
    .max(BALANCE.shipMaxHealth),
  damaged: z.array(module),
  disabled: z.array(module),
  discoveries: z
    .array(
      z.object({
        level: z.union([
          z.literal(DISCOVERY_LEVELS.star),
          z.literal(DISCOVERY_LEVELS.planets),
          z.literal(DISCOVERY_LEVELS.environment),
        ]),
        system,
        visited: z.boolean(),
      }),
    )
    .max(GALAXY_COUNT)
    .optional(),
  encountered: z.array(z.string()),
  energy: count,
  event: z.enum(['refugees', 'archive', 'drones']).nullable(),
  explorations: z.array(savedExploration).max(MAX_PLANETS).default([]),
  galaxy: z.enum(['legacy', 'spiral', 'barred', 'elliptical', 'irregular']).default('legacy'),
  garden: count.optional(),
  generated: count,
  generation: z.union(SAVED_WORLD_GENERATIONS.map((version) => z.literal(version))).optional(),
  growth: integer,
  homeDeadline: integer,
  hull: count.max(BALANCE.shipMaxHealth),
  influence: count,
  lifeSupported: z.boolean(),
  location: savedLocation,
  log: z
    .array(
      z.object({text: z.string(), tone: z.enum(['info', 'warning', 'discovery']), turn: integer}),
    )
    .max(MAX_LOG_ENTRIES),
  modules: savedModules,
  mothership: z
    .discriminatedUnion('kind', [
      z.object({kind: z.literal('unbuilt')}),
      z.object({
        kind: z.literal('building'),
        progress: count,
        required: count.positive(),
        yard: z.string().min(1).optional(),
      }),
      z.object({kind: z.literal('ready')}),
    ])
    .default({kind: 'ready'}),
  orders: z.array(z.never()).length(0),
  origin: z.object({planet: z.string().min(1), system}).optional(),
  paused: z.array(module).default([]),
  pausedTasks: z
    .array(z.string().min(1).max(MAX_TASK_IDENTIFIER))
    .max(MAX_PAUSED_TASKS)
    .default([]),
  phase: z
    .enum(['home', 'journey', 'won', 'lost'])
    .transform((phase) => (phase === 'won' ? 'journey' : phase)),
  planets: z.array(planet).min(1).max(MAX_PLANETS),
  population: integer,
  populationChange: z.number().int().finite().default(0),
  priority: z.array(module),
  productionLevels: z
    .partialRecord(z.enum(PRODUCTION_MODULES), z.array(integer.min(1).max(FACILITY_RULES.maxLevel)))
    .optional(),
  professions: professions.optional(),
  random: integer,
  recoveryProgress: count.default(0),
  research: z.object({
    active: research.nullable(),
    completed: z.array(research),
    progress: z.record(research, count),
  }),
  routes: z.array(
    z.object({from: system, progress: count, required: count.positive(), to: system}),
  ),
  routeTask: z.object({allocation: count.positive(), target: system}).nullable(),
  sections: integer,
  seed: integer,
  sharedPausedTasks: z
    .array(
      z
        .string()
        .min(1)
        .max(MAX_TASK_IDENTIFIER)
        .refine((id) => isSharedTask(id) || isRetiredTrainingTask(id)),
    )
    .max(MAX_PAUSED_TASKS)
    .default([]),
  shields: count,
  shortage: integer,
  sources: savedSources.default(EMPTY_SOURCES),
  stars: z
    .array(savedStar)
    .max(GALAXY_COUNT)
    .refine((stars) => new Set(stars.map((entry) => entry.system)).size === stars.length)
    .optional(),
  statusEffects: savedStatusEffects,
  training: z
    .object({
      amount: count,
      progress: count,
      required: count,
      source: populationSource,
      target: z.enum([...PROFESSION_IDS, 'builder']),
    })
    .nullable()
    .transform((training) =>
      training === null || training.target === 'builder'
        ? null
        : {...training, target: training.target},
    )
    .default(null),
  turn: integer.positive(),
  upgrades: z.array(research),
  upkeep: count,
  version: savedStateVersion,
})
const shipMask = Object.fromEntries(MOTHERSHIP_FIELDS.map((key) => [key, true])) as Record<
  (typeof MOTHERSHIP_FIELDS)[number],
  true
>
const fleetShip = rawSchema
  .pick(shipMask)
  .extend({
    shipId: z.string().min(1).max(MAX_TASK_IDENTIFIER),
    shipName: z.string().min(1).max(MAX_TASK_IDENTIFIER),
  })
  .transform((ship) => ({
    ...ship,
    garden: ship.garden ?? (ship.modules.hydroponics ?? 0) * BALANCE.gardenSeed,
    modules: restoreModules(ship.modules, ship.mothership.kind === 'ready'),
    professions:
      ship.professions === undefined
        ? legacyProfessions(ship.population)
        : {
            crew: ship.professions.crew,
            researcher: ship.professions.researcher,
            worker: ship.professions.worker,
          },
  }))
const schema = rawSchema
  .extend({
    fleet: z.array(fleetShip).max(BALANCE.shipMaxHealth).default([]),
    nextMothership: integer.min(2).default(2),
    shipId: z.string().min(1).max(MAX_TASK_IDENTIFIER).default('mothership'),
    shipName: z.string().min(1).max(MAX_TASK_IDENTIFIER).default('모함 아크'),
  })
  .refine(validSavedHosts)
  .refine((state) => {
    const bodies = new Map(state.planets.map((body) => [body.id, body]))
    return state.planets.every((body) => {
      if (body.satellite === undefined) {
        return true
      }
      const parent = bodies.get(body.satellite.parent)
      return (
        parent !== undefined &&
        parent.id !== body.id &&
        parent.system === body.system &&
        parent.host === body.host &&
        parent.satellite === undefined &&
        parent.belt === undefined &&
        parent.formation !== null &&
        body.belt === undefined &&
        body.formation !== null
      )
    })
  })
  .refine((state) => {
    const ids = new Set(state.planets.map((entry) => entry.id))
    return (
      state.location.kind === 'warp' ||
      (state.location.kind === 'orbit'
        ? ids.has(state.location.planet) ||
          state.location.planet === `star:${state.location.system}`
        : ids.has(state.location.from) && ids.has(state.location.target))
    )
  })
  .refine((state) => {
    const catalog = galaxyCatalog(state)
    const identifiers = [
      ...state.planets.map((planet) => planet.system),
      ...(state.stars ?? []).map((star) => star.system),
      ...(state.discoveries ?? []).map((entry) => entry.system),
      ...state.routes.flatMap((route) => [route.from, route.to]),
      ...(state.location.kind === 'warp'
        ? [state.location.from, state.location.to]
        : [state.location.system]),
    ]
    return (
      identifiers.every(
        (id) =>
          catalog.byId.has(id) ||
          ((state.generation ?? 0) < EXPLORATION_WORLD_GENERATION && isLegacySystem(id)),
      ) &&
      ((state.generation ?? 0) < 2 ||
        state.generation === RESOURCE_WORLD_GENERATION ||
        (state.discoveries !== undefined &&
          state.stars !== undefined &&
          new Set(state.discoveries.map((entry) => entry.system)).size ===
            state.discoveries.length &&
          state.stars.every((star) =>
            state.discoveries!.some((entry) => entry.system === star.system),
          ) &&
          state.planets.every((planet) =>
            state.discoveries!.some((entry) => entry.system === planet.system && entry.level >= 2),
          )))
    )
  })
  .refine(
    (state) =>
      (state.generation ?? 0) < EXPLORATION_WORLD_GENERATION ||
      (state.origin !== undefined && state.candidate !== undefined),
  )
  .transform((state) => ({
    ...state,
    garden: state.garden ?? (state.modules.hydroponics ?? 0) * BALANCE.gardenSeed,
    modules: restoreModules(state.modules, state.mothership.kind === 'ready'),
    professions:
      state.professions === undefined
        ? legacyProfessions(state.population)
        : {
            crew: state.professions.crew,
            researcher: state.professions.researcher,
            worker: state.professions.worker,
          },
  }))
  .transform((state) => {
    const migrated = migrateWorld({...state, version: STATE_VERSION})
    const production =
      state.version < PRODUCTION_STATE_VERSION ? migrateProduction(migrated) : migrated
    const developed =
      state.version < COLONY_DEVELOPMENT_STATE_VERSION
        ? restoreColonyDevelopment(production)
        : restoreHomeDevelopment(production)
    const staffed = {...developed, planets: developed.planets.map(normalizeWorkforce)}
    return reconcileCommanders(
      restoreOrbitalStations(
        restoreHomeDisaster(restoreHomeEffects(removeConstructionYards(staffed))),
      ),
    )
  })
  .refine((state) => {
    const catalog = galaxyCatalog(state)
    const explorations = state.explorations ?? []
    const ships = [state, ...(state.fleet ?? [])]
    const shipIds = ships.map((ship) => ship.shipId)
    return (
      new Set(shipIds).size === ships.length &&
      ships.every((ship) => {
        const {location} = ship
        return location.kind === 'warp'
          ? catalog.byId.has(location.from) && catalog.byId.has(location.to)
          : (location.kind === 'orbit' &&
              location.planet === `star:${location.system}` &&
              catalog.byId.has(location.system)) ||
              state.planets.some(
                (planet) =>
                  planet.id === (location.kind === 'orbit' ? location.planet : location.from) &&
                  planet.system === location.system,
              )
      }) &&
      new Set(ships.flatMap((ship) => ship.crafts.map((craft) => craft.id))).size ===
        ships.reduce((sum, ship) => sum + ship.crafts.length, 0) &&
      catalog.byId.has(state.origin.system) &&
      catalog.byId.has(state.candidate) &&
      state.planets.some(
        (planet) => planet.id === state.origin.planet && planet.system === state.origin.system,
      ) &&
      new Set(state.planets.map((planet) => planet.id)).size === state.planets.length &&
      new Set(explorations.map((event) => event.id)).size === explorations.length &&
      new Set(explorations.map((event) => event.planet)).size === explorations.length &&
      explorations.every((event) =>
        state.planets.some(
          (planet) =>
            planet.id === event.planet &&
            planet.system === event.system &&
            planet.explorationRoll?.occurred === true,
        ),
      ) &&
      state.planets.every(
        (planet) =>
          !planet.explorationRoll?.occurred ||
          explorations.some((event) => event.planet === planet.id),
      )
    )
  })
export const encodeSave = (state: GameState, clock?: JourneyClock) =>
  JSON.stringify({...standaloneCruiseState(state, clock), orders: []})
export const decodeSave = (text: string): GameState | null => {
  try {
    const result = schema.safeParse(JSON.parse(text))
    if (!result.success) {
      return null
    }
    const state = restoreTaskPauses(result.data, MAX_PAUSED_TASKS)
    return state === null ? null : applyResearch(state)
  } catch {
    return null
  }
}
