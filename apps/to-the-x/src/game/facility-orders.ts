import {orderEnergy} from './order-energy'
import {BALANCE} from './balance'
import {FACILITIES, FACILITY_CHANGE_NAMES} from './catalog'
import {FACILITY_RULES} from './facilities'
import {groundWorks, startGroundConstruction} from './ground-construction'
import {isProductionModule} from './production-slots'
import {record, spendEnergy} from './state'
import {facilityHost} from './orbital-station'
import type {Failure, GameDraft, ManageFacilityOrder, Order} from './types'
export const buildFacility = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'facility'
    }
  >,
): Failure | null => {
  const {location} = state
  const planet = facilityHost(state, order.planet)
  if (
    location.kind !== 'orbit' ||
    location.planet !== planet?.id ||
    !planet.colony ||
    (planet.destroyAtTurn !== undefined && state.turn > planet.destroyAtTurn)
  ) {
    return 'unavailable'
  }
  return (order.facility === 'shipyard') === (order.planet !== planet.id)
    ? startGroundConstruction(state, planet, order.facility)
    : 'unavailable'
}
type DraftPlanet = GameDraft['planets'][number]
type DraftBuilding = DraftPlanet['buildings'][number]
const facilityUnderConstruction = (
  state: GameDraft,
  planet: DraftPlanet,
  building: DraftBuilding,
): boolean =>
  (planet.groundConstruction?.some(
    (job) => job.kind === 'facility' && job.building === building.id,
  ) ??
    false) ||
  (isProductionModule(building.kind) &&
    groundWorks(state, planet, building.kind).includes(building.id))

export const manageFacility = (state: GameDraft, order: ManageFacilityOrder): Failure | null => {
  const {location} = state
  const planet = facilityHost(state, order.planet)
  if (
    location.kind !== 'orbit' ||
    location.planet !== planet?.id ||
    !planet.colony ||
    (planet.destroyAtTurn !== undefined && state.turn > planet.destroyAtTurn)
  ) {
    return 'unavailable'
  }
  const building = planet.buildings.find(
    (entry) =>
      entry.id === order.building && (entry.kind === 'shipyard') === (order.planet !== planet.id),
  )
  if (building === undefined) {
    return 'unavailable'
  }
  switch (order.action) {
    case 'upgrade':
      if (building.level >= FACILITY_RULES.maxLevel) {
        return 'completed'
      }
      return startGroundConstruction(state, planet, building.kind, building)
    case 'demolish':
      if (facilityUnderConstruction(state, planet, building)) {
        return 'busy'
      }
      if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
        return 'no-energy'
      }
      const {profession} = FACILITIES[building.kind]
      planet.professions[profession] = Math.max(0, planet.professions[profession] - building.staff)
      planet.buildings = planet.buildings.filter((entry) => entry.id !== building.id)
      break
    case 'enable':
    case 'disable':
      if (building.enabled === (order.action === 'enable')) {
        return 'completed'
      }
      building.enabled = order.action === 'enable'
      break
  }
  record(
    state,
    `${planet.name} · ${FACILITIES[building.kind].name} ${FACILITY_CHANGE_NAMES[order.action]}`,
  )
  return null
}
