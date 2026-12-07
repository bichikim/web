import {BALANCE} from './balance'
import {FACILITIES} from './catalog'
import {completeCraft} from './complete-craft'
import type {CraftColonyPower} from './craft-supply'
import {buildingSpace, colonyOutput, facilityCost} from './facilities'
import {groundAvailablePower, groundWorkEnergy, spendGroundWorkPower} from './ground-power'
import {mothershipId} from './mothership-fleet'
import {constructionName} from './orders'
import {groundSlot, groundSlotRate} from './production-slots'
import {activeGroundBuildJobs, groundBuildCapacity, groundBuildJobs} from './construction-workforce'
import {commanderMultiplier} from './commanders'
import {SETTINGS} from './settings/current'
import {stationId, stationName} from './orbital-station'
import {planetDestroyed} from './planet-disaster'
import {record, spendResources, spendWarehouseResources} from './state'
import type {
  Failure,
  GameDraft,
  GameState,
  GroundConstruction,
  GroundFacilityConstruction,
  Order,
  Planet,
  ProductionModule,
} from './types'

type DraftPlanet = GameDraft['planets'][number]
export const groundWorks = (state: GameState, planet: Planet, kind: ProductionModule) => [
  ...(planet.groundConstruction ?? [])
    .filter((job) => (kind === 'shipyard' ? job.kind === 'craft' : job.kind === 'facility'))
    .map((job) => job.slot),
  ...(kind === 'shipyard'
    ? [state, ...(state.fleet ?? [])].flatMap(({location, mothership}) => {
        if (
          location.kind !== 'orbit' ||
          location.planet !== planet.id ||
          mothership.kind !== 'building'
        ) {
          return []
        }
        const yard =
          mothership.yard ?? planet.buildings.find((building) => building.kind === 'shipyard')?.id
        return yard === undefined ? [] : [yard]
      })
    : []),
]

export const groundProductionSlot = (state: GameState, planet: Planet, kind: ProductionModule) =>
  planet.orbitalStation ? groundSlot(planet, kind, groundWorks(state, planet, kind)) : undefined

export const noGroundSlot = (planet: Planet, kind: ProductionModule): Failure =>
  planet.orbitalStation &&
  planet.buildings.some(
    ({id, kind: facility}) => facility === kind && groundSlotRate(planet, id) > 0,
  )
    ? 'busy'
    : 'unavailable'

const appendWork = (
  planet: DraftPlanet,
  slot: string,
  plan:
    | {kind: 'facility'; facility: GroundFacilityConstruction['facility']; building?: string}
    | {kind: 'craft'; role: 'scout' | 'miner'; ship: string}
    | {kind: 'station'},
  required: number,
): void => {
  const id = `ground-build:${planet.id}:${planet.nextBuilding}`
  planet.nextBuilding += 1
  planet.groundConstruction = [
    ...(planet.groundConstruction ?? []),
    {...plan, id, progress: 0, required, slot},
  ]
}

export const startGroundConstruction = (
  state: GameDraft,
  planet: DraftPlanet,
  facility: GroundFacilityConstruction['facility'],
  building?: DraftPlanet['buildings'][number],
): Failure | null => {
  const capacity = groundBuildCapacity(planet)
  if (facility === 'construction-yard' || capacity === 0) {
    return 'unavailable'
  }
  const jobs = groundBuildJobs(planet)
  if (jobs.length >= capacity) {
    return 'busy'
  }
  const facilityJobs = jobs.filter((job) => job.kind === 'facility')
  if (building !== undefined && facilityJobs.some((job) => job.building === building.id)) {
    return 'busy'
  }
  const pendingSpace = facilityJobs
    .filter((job) => job.building === undefined && job.facility !== 'shipyard')
    .reduce((space, job) => space + FACILITIES[job.facility].space, 0)
  if (
    building === undefined &&
    facility !== 'shipyard' &&
    buildingSpace(planet) + pendingSpace + FACILITIES[facility].space > planet.space
  ) {
    return 'capacity'
  }
  if (
    groundAvailablePower(state, planet) <
    groundWorkEnergy(state, planet) + SETTINGS.development.facilityEnergy
  ) {
    return 'no-energy'
  }
  if (
    !spendResources(
      state,
      building === undefined ? FACILITIES[facility].cost : facilityCost(building),
    )
  ) {
    return 'no-stock'
  }
  appendWork(
    planet,
    `construction:${planet.nextBuilding}`,
    {building: building?.id, facility, kind: 'facility'},
    SETTINGS.development.facilityWork * (building?.level ?? 1),
  )
  return null
}

export const startOrbitalStation = (state: GameDraft, target: string): Failure | null => {
  const planet = state.planets.find((entry) => entry.id === target)
  if (planet === undefined || !planet.colony || planetDestroyed(planet, state.turn)) {
    return 'unavailable'
  }
  if (planet.orbitalStation) {
    return 'completed'
  }
  const jobs = groundBuildJobs(planet)
  const capacity = groundBuildCapacity(planet)
  if (capacity === 0) {
    return 'unavailable'
  }
  if (jobs.length >= capacity || jobs.some((job) => job.kind === 'station')) {
    return 'busy'
  }
  if (
    colonyOutput(planet).energy <
    groundWorkEnergy(state, planet) + SETTINGS.development.facilityEnergy
  ) {
    return 'no-energy'
  }
  if (!spendWarehouseResources(planet.warehouse, FACILITIES.shipyard.cost)) {
    return 'no-stock'
  }
  appendWork(
    planet,
    `construction:${planet.nextBuilding}`,
    {kind: 'station'},
    SETTINGS.development.facilityWork,
  )
  return null
}

export const startGroundCraft = (
  state: GameDraft,
  order: Extract<Order, {type: 'craft'}>,
): Failure | null => {
  const {location} = state
  const planet = state.planets.find((entry) => stationId(entry.id) === order.planet)
  if (
    location.kind !== 'orbit' ||
    location.planet !== planet?.id ||
    !planet.colony ||
    (planet.destroyAtTurn !== undefined && state.turn > planet.destroyAtTurn)
  ) {
    return 'unavailable'
  }
  const slot = groundProductionSlot(state, planet, 'shipyard')
  if (slot === undefined) {
    return noGroundSlot(planet, 'shipyard')
  }
  if (groundAvailablePower(state, planet) < groundWorkEnergy(state, planet) + BALANCE.workEnergy) {
    return 'no-energy'
  }
  if (!spendResources(state, SETTINGS.actionCosts.craft)) {
    return 'no-stock'
  }
  appendWork(
    planet,
    slot.id,
    {kind: 'craft', role: order.role, ship: mothershipId(state)},
    SETTINGS.operations.craftWork,
  )
  return null
}

const finishFacility = (
  state: GameDraft,
  planet: DraftPlanet,
  job: GroundFacilityConstruction,
): void => {
  const target = planet.buildings.find((entry) => entry.id === job.building)
  if (job.building === undefined) {
    planet.buildings.push({
      enabled: true,
      id: `${planet.id}:build:${job.id.split(':').at(-1)}`,
      kind: job.facility,
      level: 1,
      staff: 0,
    })
  } else if (target !== undefined) {
    target.level += 1
  }
  record(
    state,
    `${planet.name} · ${FACILITIES[job.facility].name} ${target === undefined ? '건설' : '개선'}`,
  )
}
const advanceWork = (
  state: GameDraft,
  planet: DraftPlanet,
  work: {job: NonNullable<DraftPlanet['groundConstruction']>[number]; rate: number},
  {budget, fast}: {budget: NonNullable<ReturnType<CraftColonyPower['get']>>; fast: boolean},
): GroundConstruction[] => {
  const {job, rate} = work
  const ship =
    job.kind === 'craft'
      ? [state, ...(state.fleet ?? [])].find((entry) => mothershipId(entry) === job.ship)
      : undefined
  if (job.kind === 'craft' && (ship === undefined || ship.hull <= 0)) {
    return []
  }
  const energy = job.kind === 'craft' ? BALANCE.workEnergy : SETTINGS.development.facilityEnergy
  if (
    rate <= 0 ||
    state.sharedPausedTasks.includes(job.id) ||
    (ship !== undefined &&
      (ship.location.kind !== 'orbit' || ship.location.planet !== planet.id)) ||
    !spendGroundWorkPower(budget, energy, job.kind === 'station' ? 'local' : 'linked')
  ) {
    return [job]
  }
  job.progress = fast ? job.required : job.progress + rate
  if (job.progress < job.required) {
    return [job]
  }
  if (job.kind === 'facility') {
    finishFacility(state, planet, job)
  } else if (job.kind === 'station') {
    planet.orbitalStation = true
    record(state, `${stationName(planet)} 건설`, 'discovery')
  } else if (ship !== undefined) {
    completeCraft(ship, job.role, state.turn)
    record(state, `${planet.name} · ${constructionName(job.role)}`, 'discovery')
  }
  return []
}

export const advanceGroundConstruction = (
  state: GameDraft,
  power: CraftColonyPower,
  fast = false,
): void => {
  for (const planet of state.planets) {
    const available = power.get(planet.id)
    if (planet.groundConstruction !== undefined && available !== undefined) {
      const active = new Set(activeGroundBuildJobs(planet).map(({id}) => id))
      const work = planet.groundConstruction.map((job) => ({
        job,
        rate:
          job.kind === 'craft'
            ? groundSlotRate(planet, job.slot)
            : active.has(job.id)
              ? BALANCE.groundConstructionRate * commanderMultiplier(state, 'chief', planet.id)
              : 0,
      }))
      planet.groundConstruction = work.flatMap((item) =>
        advanceWork(state, planet, item, {budget: available, fast}),
      )
    }
  }
}
