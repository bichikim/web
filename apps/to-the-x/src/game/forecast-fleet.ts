import {canExchange, shipSharingPoint} from './resource-sharing'
import {BALANCE} from './balance'
import {populationMinimum} from './population-minimum'
import {mothershipFleet} from './mothership-fleet'
import {supplyGroups} from './supply-groups'
import {forecastSurvival} from './forecast-survival'
import {SETTLEMENT_RULES} from './settlement-status'
import type {GameState} from './types'
export const FLEET_FORECAST_COUNT = SETTLEMENT_RULES.shipCount
export const habitableMotherships = (state: GameState) => {
  const groups = supplyGroups(state, 'ships')
  const first = groups.next()
  groups.return()
  const group = first.done ? undefined : first.value
  const ships = mothershipFleet(state).filter(
    (ship) =>
      ship.mothership.kind === 'ready' &&
      ship.hull > 0 &&
      ship.location.kind === 'orbit' &&
      ship.population + ship.children >= populationMinimum(BALANCE.shipHabitat) &&
      (group === undefined || group.ships.includes(ship.shipId)),
  )
  if (group !== undefined) {
    return ships
  }
  for (const [index, ship] of ships.entries()) {
    const neighbor = ships
      .slice(index + 1)
      .find((other) => canExchange(shipSharingPoint(state, ship), shipSharingPoint(state, other)))
    if (neighbor !== undefined) {
      return [ship, neighbor]
    }
  }
  return ships.slice(0, 1)
}
export const forecastFleet = forecastSurvival
