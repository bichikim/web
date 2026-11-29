import {connectedMotherships} from './connected-motherships'
import {constructionBase} from './departure'
import {freeCrew} from './crew-professions'
import {colonyOutput} from './facilities'
import {unassignedPopulation} from './facility-workforce'
import {groundAvailablePower, groundWorkEnergy} from './ground-power'
import {mothershipFleet, mothershipId, selectMothership} from './mothership-fleet'
import {baseSharingPoint, canExchange, shipSharingPoint} from './resource-sharing'
import {nearbyBases, spendableEnergy} from './state'
import type {GameState, MothershipState, Planet, ResourceId} from './types'

export interface ResourceAnchor {
  readonly kind: 'colony' | 'ship'
  readonly id: string
}

export interface ResourceAccess {
  readonly bases: readonly Planet[]
  readonly ships: readonly MothershipState[]
  readonly energy: number
  readonly energySite: string | undefined
  readonly aboard: boolean
}

export const referenceResourceAnchor = (state: GameState): ResourceAnchor => ({
  id: mothershipId(state),
  kind: 'ship',
})

export const chiefResourceAnchor = (state: GameState): ResourceAnchor => {
  const site = state.commanders?.find(({role}) => role === 'chief')?.site
  if (site === undefined || site === null) {
    return referenceResourceAnchor(state)
  }
  return {id: site, kind: state.planets.some(({id}) => id === site) ? 'colony' : 'ship'}
}

const emptyAccess: ResourceAccess = {
  aboard: false,
  bases: [],
  energy: 0,
  energySite: undefined,
  ships: [],
}

export const resourceAccess = (state: GameState, anchor: ResourceAnchor): ResourceAccess => {
  if (anchor.kind === 'ship') {
    const ship = selectMothership(state, anchor.id)
    if (ship === null) {
      return emptyAccess
    }
    const aboard = ship.mothership.kind === 'ready' && ship.hull > 0
    return {
      aboard,
      bases: nearbyBases(ship),
      energy: spendableEnergy(ship),
      energySite: aboard ? anchor.id : constructionBase(ship)?.id,
      ships: [ship, ...connectedMotherships(ship)],
    }
  }
  const colony = state.planets.find(({id, colony}) => id === anchor.id && colony)
  if (colony === undefined) {
    return emptyAccess
  }
  const origin = baseSharingPoint(colony)
  return {
    aboard: false,
    bases: nearbyBases(state, origin),
    energy: Math.max(
      0,
      groundAvailablePower(state, colony, colonyOutput(colony).energy) -
        groundWorkEnergy(state, colony),
    ),
    energySite: colony.id,
    ships: mothershipFleet(state).filter(
      (ship) =>
        ship.mothership.kind === 'ready' &&
        ship.hull > 0 &&
        canExchange(origin, shipSharingPoint(state, ship)),
    ),
  }
}

export const resourceStock = (access: ResourceAccess, resource: ResourceId): number =>
  access.ships.reduce((total, ship) => total + (ship.hull > 0 ? ship.cargo[resource] : 0), 0) +
  access.bases.reduce((total, base) => total + base.warehouse[resource], 0)

export const resourcePopulation = (access: ResourceAccess): number =>
  access.ships.reduce((total, ship) => total + ship.population + ship.children, 0) +
  access.bases.reduce((total, base) => total + base.population, 0)

export const availableResourcePopulation = (access: ResourceAccess): number =>
  access.ships
    .filter((ship) => ship.mothership.kind === 'ready' && ship.hull > 0)
    .reduce((total, ship) => total + Math.floor(freeCrew(ship, 'population')), 0) +
  access.bases.reduce((total, base) => total + Math.floor(unassignedPopulation(base)), 0)
