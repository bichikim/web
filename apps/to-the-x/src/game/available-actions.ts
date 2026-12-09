import {mothershipId, objectMothership, selectMothership} from './mothership-fleet'
import {isOrderReserved} from './is-order-reserved'
import {populationMinimum} from './population-minimum'
import {productionSlots} from './production-slots'
import {siteBuildings, stationHost} from './orbital-station'
import {MODULES, RESEARCH} from './catalog'
import {executeOrder} from './orders'
import {galaxyCatalog} from './generation/galaxy'
import {currentSystem, nearbyBases} from './state'
import {stellarSystemId} from './stellar-objects'
import {orderQuantities} from './order-quantities'
import {
  BUILDABLE_FACILITIES,
  type GameState,
  INSTALLABLE_MODULES,
  type Order,
  type Planet,
  PRODUCTION_MODULES,
  PROFESSION_IDS,
  type ResearchId,
  RESOURCE_IDS,
  SOURCE_IDS,
} from './types'
const POPULATION_SOURCES = ['population', ...PROFESSION_IDS] as const
const CACHE = new WeakMap<GameState, Map<string, readonly Order['type'][]>>()
const FACILITY_CHANGES = ['upgrade', 'enable', 'disable', 'demolish'] as const
const JOBS = ['survey', ...SOURCE_IDS] as const
const MIN_ALLOCATION = 4
const RESEARCH_IDS = Object.keys(RESEARCH) as ResearchId[]
const MODULE_IDS = INSTALLABLE_MODULES
const researchOrders = (): readonly Order[] =>
  RESEARCH_IDS.map((research) => ({research, type: 'research'}))
const buildingOrders = (planet: Planet, target: string): readonly Order[] =>
  siteBuildings(planet, target).flatMap((building) =>
    FACILITY_CHANGES.map(
      (action): Order => ({
        action,
        building: building.id,
        planet: target,
        type: 'manage-facility',
      }),
    ),
  )
const stationOrders = (planet: Planet, target: string): readonly Order[] => [
  {planet: target, type: 'mothership'},
  {planet: target, role: 'scout', type: 'craft'},
  {planet: target, role: 'miner', type: 'craft'},
  {facility: 'shipyard', planet: target, type: 'facility'},
  ...buildingOrders(planet, target),
]
const transferOrders = (planet: string): readonly Order[] =>
  [...RESOURCE_IDS, 'population' as const].flatMap((resource) =>
    (['to-ship', 'to-base'] as const).map(
      (direction): Order => ({amount: 1, direction, planet, resource, type: 'transfer'}),
    ),
  )
const planetOrders = (state: GameState, planet: Planet): readonly Order[] => [
  {planet: planet.id, type: 'station'},
  ...BUILDABLE_FACILITIES.filter(
    () => planet.colony && state.location.kind === 'orbit' && state.location.planet === planet.id,
  ).map((facility): Order => ({facility, planet: planet.id, type: 'facility'})),
  ...buildingOrders(planet, planet.id),
  ...(planet.colony ? transferOrders(planet.id) : []),
  ...orderQuantities('move').map((amount): Order => ({amount, planet: planet.id, type: 'move'})),
  {planet: planet.id, population: populationMinimum(planet.habitat), type: 'settle'},
  {planet: planet.id, type: 'reclaim'},
  {planet: planet.id, type: 'restore'},
  ...state.crafts
    .filter((craft) => craft.status === 'docked')
    .flatMap((craft) =>
      JOBS.filter((job) =>
        job === 'survey' ? craft.role === 'scout' : craft.role === 'miner',
      ).map(
        (job): Order => ({
          allocation: MIN_ALLOCATION,
          crafts: [craft.id],
          job,
          partial: false,
          planet: planet.id,
          sustainable: true,
          type: 'send',
        }),
      ),
    ),
  ...(planet.id === state.origin.planet ? researchOrders() : []),
]
const systemOrders = (target: string): readonly Order[] => [
  {target, type: 'analyze'},
  ...orderQuantities('route').map((amount): Order => ({amount, target, type: 'route'})),
  {force: false, target, type: 'warp'},
  {force: true, target, type: 'warp'},
]
const shipOrders = (state: GameState): readonly Order[] => [
  ...POPULATION_SOURCES.flatMap((source) =>
    PROFESSION_IDS.map((target): Order => ({amount: 1, source, target, type: 'train'})),
  ),
  ...MODULE_IDS.map(
    (module): Order => ({enabled: state.paused.includes(module), module, type: 'toggle-module'}),
  ),
  ...MODULE_IDS.map((module): Order => ({module, type: 'module'})),
  ...PRODUCTION_MODULES.flatMap((module) =>
    productionSlots(state, module).map((slot): Order => ({module, slot, type: 'module'})),
  ),
  ...MODULE_IDS.map((module): Order => ({module, type: 'dismantle-module'})),
  {module: 'section', type: 'module'},
  {fromShip: true, type: 'mothership'},
  {role: 'scout', type: 'craft'},
  {role: 'miner', type: 'craft'},
  {type: 'repair'},
  ...researchOrders(),
  ...nearbyBases(state).flatMap(({id}) => transferOrders(id)),
  ...state.crafts.flatMap((craft): Order[] => [
    {craft: craft.id, type: 'return'},
    {craft: craft.id, type: 'abandon'},
  ]),
]
const candidateOrders = (state: GameState, selection: string): readonly Order[] => {
  if (selection === 'ship' || selection === mothershipId(state)) {
    return shipOrders(state)
  }
  const craft = state.crafts.find((entry) => entry.id === selection)
  if (craft !== undefined) {
    return [
      {craft: craft.id, type: 'return'},
      {craft: craft.id, type: 'abandon'},
    ]
  }
  const station = stationHost(state, selection)
  if (station !== undefined) {
    return station.system === currentSystem(state)
      ? stationOrders(station, selection)
      : [{planet: selection, type: 'mothership'}]
  }
  const planet = state.planets.find((entry) => entry.id === selection)
  if (planet !== undefined) {
    return planet.system === currentSystem(state)
      ? planetOrders(state, planet)
      : planet.colony
        ? [{planet: planet.id, type: 'station'}]
        : []
  }
  const system = stellarSystemId(selection)
  return galaxyCatalog(state).byId.has(system) ? systemOrders(system) : []
}
/** Tests choices against the order preview and keeps travel visible when only energy is missing. */
export const availableActions = (state: GameState, selection: string): readonly Order['type'][] => {
  const cached = CACHE.get(state)?.get(selection)
  if (cached !== undefined) {
    return cached
  }
  const owner = objectMothership(state, selection)
  const focused = owner === undefined ? state : selectMothership(state, owner.shipId)!
  const candidates = candidateOrders(focused, selection).filter(
    (order) => !isOrderReserved(focused, order),
  )
  const types = [...new Set(candidates.map((order) => order.type))]
  const result = types.filter((type) =>
    candidates.some((order) => {
      if (order.type !== type) {
        return false
      }
      const preview = executeOrder(focused, order, 'preview')
      return preview.ok || (preview.reason === 'no-energy' && (type === 'warp' || type === 'move'))
    }),
  )
  const entries = CACHE.get(state) ?? new Map<string, readonly Order['type'][]>()
  entries.set(selection, result)
  CACHE.set(state, entries)
  return result
}
