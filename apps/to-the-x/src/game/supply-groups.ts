import {BALANCE} from './balance'
import {colonyOutput} from './facilities'
import {longTermEnvironment} from './base-lifetime'
import {mothershipFleet} from './mothership-fleet'
import {populationMinimum} from './population-minimum'
import {
  baseSharingPoint,
  canExchange,
  type SharingPoint,
  shipSharingPoint,
} from './resource-sharing'
import {SETTLEMENT_RULES} from './settlement-status'
import type {GameState} from './types'
export interface SupplyGroup {
  readonly bases: readonly string[]
  readonly ships: readonly string[]
  readonly eligible: number
}
interface Member {
  readonly id: string
  readonly point: SharingPoint | null
}
function* triples(members: readonly Member[]): Generator<readonly Member[], void, undefined> {
  for (const [index, first] of members.entries()) {
    const neighbors = members
      .slice(index + 1)
      .filter((other) => canExchange(first.point, other.point))
    for (const [secondIndex, second] of neighbors.entries()) {
      for (let thirdIndex = secondIndex + 1; thirdIndex < neighbors.length; thirdIndex += 1) {
        const third = neighbors[thirdIndex]
        if (canExchange(second.point, third.point)) {
          yield [first, second, third]
        }
      }
    }
  }
}
/** Single-pass candidates in colony, outpost, fleet order; stops work when iteration ends. */
export function* supplyGroups(
  state: GameState,
  scope: 'all' | 'ships' = 'all',
): Generator<SupplyGroup, void, undefined> {
  if (scope === 'all') {
    const bases = state.planets.filter((planet) => {
      const output = colonyOutput(planet)
      return (
        planet.colony &&
        planet.surveyed &&
        longTermEnvironment(planet, state.turn) &&
        output.habitat >= SETTLEMENT_RULES.minimumHabitat &&
        planet.population >= output.minimum
      )
    })
    for (const planet of bases) {
      if (colonyOutput(planet).habitat >= SETTLEMENT_RULES.colonyHabitat) {
        yield {bases: [planet.id], eligible: 1, ships: []}
      }
    }
    for (const members of triples(
      bases.map((planet) => ({id: planet.id, point: baseSharingPoint(planet)})),
    )) {
      yield {
        bases: members.map((entry) => entry.id),
        eligible: SETTLEMENT_RULES.outpostCount,
        ships: [],
      }
    }
  }
  const ships = mothershipFleet(state).filter(
    (ship) =>
      ship.mothership.kind === 'ready' &&
      ship.hull > 0 &&
      ship.location.kind === 'orbit' &&
      ship.population + ship.children >= populationMinimum(BALANCE.shipHabitat),
  )
  for (const members of triples(
    ships.map((ship) => ({id: ship.shipId, point: shipSharingPoint(state, ship)})),
  )) {
    yield {bases: [], eligible: SETTLEMENT_RULES.shipCount, ships: members.map((entry) => entry.id)}
  }
}
