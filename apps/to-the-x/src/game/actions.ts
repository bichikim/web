import {completedUpgrades} from './apply-research'
import {orderEnergy} from './order-energy'
import {populationMinimum} from './population-minimum'
import {routeBetween} from './routes'
import {cruiseEnergy, cruiseLegDistance} from './cruise-distance'
import {warpReach} from './warp-reach'
import {WARP_TURNS} from './warp-duration'
import {buildFacility, manageFacility} from './facility-orders'
import {startOrbitalStation} from './ground-construction'
import {createBuildings, initialSettlementSpace} from './facilities'
import {installedProfessions} from './facility-workforce'
import {transferPopulation} from './core/transfer-population'
import {COLONISTS, freeCrew} from './crew-professions'
import {startShipConstruction} from './ship-construction'
import {SETTLEMENT_RULES} from './settlement-status'
import {developmentCapacity} from './generation/development-area'
import {planetDestroyed} from './planet-disaster'
import {BALANCE} from './balance'
import {SETTINGS} from './settings/current'
import {EMPTY_RESOURCES, FACILITIES, MODULES} from './catalog'
import {damageShip} from './damage'
import {
  operating,
  randomNumber,
  record,
  spendableEnergy,
  spendEnergy,
  spendResources,
} from './state'
import type {Failure, GameDraft, Order} from './types'
const routeAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'route'
    }
  >,
): Failure | null => {
  const {location} = state
  if (
    location.kind !== 'orbit' ||
    !state.modules.observatory ||
    state.damaged.includes('observatory')
  ) {
    return 'unavailable'
  }
  const route = routeBetween(state, location.system, order.target)
  if (route === undefined) {
    return 'unavailable'
  }
  if (route.progress >= route.required) {
    return 'completed'
  }
  const other = {...state, routeTask: null}
  if (spendableEnergy(other) < order.amount) {
    return 'no-energy'
  }
  if (!state.routes.includes(route)) {
    state.routes.push({...route})
  }
  state.routeTask = {allocation: order.amount, target: order.target}
  return null
}
const warpAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'warp'
    }
  >,
): Failure | null => {
  const {location} = state
  if (location.kind !== 'orbit' || !operating(state, 'warp')) {
    return 'unavailable'
  }
  if (state.crafts.some((craft) => craft.status !== 'docked' && craft.status !== 'abandoned')) {
    return 'craft-away'
  }
  const route = routeBetween(state, location.system, order.target)
  if (route === undefined) {
    return 'unavailable'
  }
  if (!warpReach(state, order.target).reachable) {
    return 'warp-out-of-range'
  }
  if (freeCrew(state, 'crew') < BALANCE.crewMinimum) {
    return 'population'
  }
  const surveyed = route.progress >= route.required
  if (!surveyed && !order.force) {
    return 'no-route'
  }
  const energy = orderEnergy(state, order).immediate
  if (spendableEnergy({...state, routeTask: null}) < energy) {
    return 'no-energy'
  }
  state.routeTask = null
  state.energy -= energy
  if (!state.routes.includes(route)) {
    state.routes.push({...route})
  }
  state.location = {
    from: location.system,
    kind: 'warp',
    remaining: WARP_TURNS,
    surveyed,
    to: order.target,
  }
  state.phase = 'journey'
  if (!surveyed) {
    const roll = randomNumber(state)
    if (roll < BALANCE.warpCriticalChance) {
      damageShip(state, BALANCE.warpCriticalDamage)
    } else if (roll < BALANCE.warpIncidentThreshold) {
      damageShip(state, BALANCE.warpIncidentDamage)
    }
    record(state, '미확보 경로로 워프. 이번 항해의 위험 판정을 완료했다.', 'warning')
  }
  return null
}
const moveAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'move'
    }
  >,
): Failure | null => {
  const {location} = state
  const distance = cruiseLegDistance(state, order.planet)
  if (distance === undefined || location.kind === 'warp') {
    return 'unavailable'
  }
  if (location.kind === 'orbit' && state.routeTask !== null) {
    return 'busy'
  }
  if (order.amount > cruiseEnergy(state, distance)) {
    return 'capacity'
  }
  const available = spendableEnergy(
    location.kind === 'cruise' ? {...state, location: {...location, allocation: 0}} : state,
  )
  if (available < order.amount) {
    return 'no-energy'
  }
  if (location.kind === 'cruise') {
    location.allocation = order.amount
    return null
  }
  state.location = {
    allocation: order.amount,
    distance,
    from: location.planet,
    kind: 'cruise',
    system: location.system,
    target: order.planet,
  }
  return null
}
const settleAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'settle'
    }
  >,
): Failure | null => {
  const {location} = state
  const planet = state.planets.find((entry) => entry.id === order.planet)
  if (
    location.kind !== 'orbit' ||
    location.planet !== planet?.id ||
    planet.colony ||
    planetDestroyed(planet, state.turn) ||
    planet.habitat < SETTLEMENT_RULES.minimumHabitat ||
    planet.space < initialSettlementSpace
  ) {
    return 'unavailable'
  }
  if (!planet.surveyed) {
    return 'not-surveyed'
  }
  if (
    order.population < populationMinimum(planet.habitat) ||
    state.population - order.population < BALANCE.crewMinimum
  ) {
    return 'population'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  if (!spendResources(state, SETTINGS.actionCosts.settle)) {
    return 'no-stock'
  }
  const people = transferPopulation(state, order.population, COLONISTS, {crew: BALANCE.crewMinimum})
  if (people === null) {
    return 'population'
  }
  state.population = people.remaining.population
  state.professions = {...people.remaining.professions}
  planet.population = people.moved.population
  const capacity = Math.max(initialSettlementSpace, developmentCapacity(planet, state.seed))
  planet.maxSpace = capacity
  planet.space = Math.min(planet.space, capacity)
  planet.colony = true
  planet.upgrades = [...completedUpgrades(planet.upgrades, state.research.completed)]
  planet.buildings = createBuildings(planet.id, SETTINGS.initial.settlement.facilities)
  planet.professions = {...people.moved.professions}
  const available = {...planet.professions}
  for (const building of planet.buildings) {
    const {profession} = FACILITIES[building.kind]
    building.staff = Math.min(building.staff, available[profession])
    available[profession] -= building.staff
  }
  planet.professions = installedProfessions(planet.buildings)
  planet.nextBuilding = planet.buildings.length + 1
  planet.warehouse = {...SETTINGS.initial.settlement.warehouse}
  record(state, `${planet.name}에 ${order.population}명의 기반을 세웠다.`, 'discovery')
  return null
}
const reclaimAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'reclaim'
    }
  >,
): Failure | null => {
  const {location} = state
  const planet = state.planets.find((entry) => entry.id === order.planet)
  if (location.kind !== 'orbit' || location.planet !== planet?.id || !planet.colony) {
    return 'unavailable'
  }
  if (planet.space >= planet.maxSpace) {
    return 'capacity'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  if (!spendResources(state, SETTINGS.actionCosts.reclaim)) {
    return 'no-stock'
  }
  planet.space = Math.min(planet.maxSpace, planet.space + SETTINGS.operations.reclaimSpace)
  if (planet.ecological) {
    planet.regeneration = Math.max(
      0,
      planet.regeneration - SETTINGS.operations.reclaimRegenerationLoss,
    )
  }
  return null
}
const restoreAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'restore'
    }
  >,
): Failure | null => {
  const {location} = state
  const planet = state.planets.find((entry) => entry.id === order.planet)
  const minimum = planet?.naturalFood?.minimum ?? 0
  const capacity = planet?.naturalFood?.capacity ?? BALANCE.naturalFoodCapacity
  if (
    location.kind !== 'orbit' ||
    location.planet !== planet?.id ||
    planetDestroyed(planet, state.turn) ||
    planet.deposits.food > minimum ||
    capacity <= minimum
  ) {
    return 'unavailable'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  if (!spendResources(state, SETTINGS.actionCosts.restore)) {
    return 'no-stock'
  }
  planet.deposits.food = Math.min(capacity, Math.max(BALANCE.restorationStock, minimum + 1))
  planet.regeneration = Math.max(1, planet.regeneration)
  return null
}
export const applyAction = (state: GameDraft, order: Order): Failure | null => {
  switch (order.type) {
    case 'module':
      return startShipConstruction(state, order)
    case 'route':
      return routeAction(state, order)
    case 'warp':
      return warpAction(state, order)
    case 'move':
      return moveAction(state, order)
    case 'settle':
      return settleAction(state, order)
    case 'facility':
      return buildFacility(state, order)
    case 'station':
      return startOrbitalStation(state, order.planet)
    case 'manage-facility':
      return manageFacility(state, order)
    case 'reclaim':
      return reclaimAction(state, order)
    case 'restore':
      return restoreAction(state, order)
    default:
      return 'unavailable'
  }
}
