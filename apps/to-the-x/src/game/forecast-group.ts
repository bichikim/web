import {BALANCE} from './balance'
import {EMPTY_RESOURCES, EMPTY_SOURCES} from './catalog'
import {longTermEnvironment} from './base-lifetime'
import {baseSharingPoint, canExchange, shipSharingPoint} from './resource-sharing'
import {mothershipFleet, selectMothership} from './mothership-fleet'
import {resolveTurn} from './resolve-turn'
import {steadyEconomy} from './steady-economy'
import type {GameState, MothershipState} from './types'
import type {SupplyGroup} from './supply-groups'
import type {SurvivalForecast} from './forecast-survival'
const inactiveShip = (state: GameState): MothershipState => ({
  ...state,
  cargo: {...EMPTY_RESOURCES},
  children: 0,
  construction: null,
  constructionJobs: undefined,
  crafts: [],
  energy: 0,
  event: null,
  garden: 0,
  hull: 0,
  modules: Object.fromEntries(
    Object.keys(state.modules).map((id) => [id, 0]),
  ) as GameState['modules'],
  mothership: {kind: 'unbuilt'},
  population: 0,
  productionLevels: undefined,
  professions: {crew: 0, researcher: 0, worker: 0},
  routeTask: null,
  shortage: 0,
  sources: {...EMPTY_SOURCES},
  training: null,
})
const projectGroup = (state: GameState, group: SupplyGroup): GameState => {
  const members = [
    ...state.planets.filter((planet) => group.bases.includes(planet.id)).map(baseSharingPoint),
    ...mothershipFleet(state)
      .filter((ship) => group.ships.includes(ship.shipId))
      .map((ship) => shipSharingPoint(state, ship)),
  ]
  const ships = mothershipFleet(state).filter(
    (ship) =>
      ship.mothership.kind === 'ready' &&
      ship.hull > 0 &&
      (group.ships.includes(ship.shipId) ||
        members.some((point) => canExchange(point, shipSharingPoint(state, ship)))),
  )
  const bases = state.planets.filter(
    (planet) =>
      group.bases.includes(planet.id) ||
      (planet.colony &&
        planet.surveyed &&
        longTermEnvironment(planet, state.turn) &&
        ships.some((ship) => canExchange(shipSharingPoint(state, ship), baseSharingPoint(planet)))),
  )
  const anchor = ships[0] === undefined ? state : selectMothership(state, ships[0].shipId)!
  const relevant = new Set([
    ...bases.map((planet) => planet.id),
    ...ships.flatMap((ship) => [
      ship.location.kind === 'orbit' ? ship.location.planet : null,
      ...ship.crafts.map((craft) => craft.planet),
    ]),
  ])
  return structuredClone({
    ...anchor,
    ...(ships.length === 0 ? inactiveShip(anchor) : {}),
    explorations: [],
    fleet: ships.slice(1),
    log: [],
    orders: [],
    planets: state.planets
      .filter((planet) => relevant.has(planet.id))
      .map((planet) =>
        bases.includes(planet)
          ? planet
          : {
              ...planet,
              buildings: [],
              colony: false,
              population: 0,
              productionLevels: undefined,
              warehouse: {...EMPTY_RESOURCES},
            },
      ),
  })
}
const connectedGroup = (state: GameState, group: SupplyGroup): boolean => {
  const points = [
    ...state.planets.filter((planet) => group.bases.includes(planet.id)).map(baseSharingPoint),
    ...mothershipFleet(state)
      .filter((ship) => group.ships.includes(ship.shipId))
      .map((ship) => shipSharingPoint(state, ship)),
  ]
  return (
    points.length === group.eligible &&
    points.every((point, index) =>
      points.slice(index + 1).every((other) => canExchange(point, other)),
    )
  )
}
/** Predicts only this group's real suppliers, excluding unrelated populations and inventories. */
export const forecastGroup = (state: GameState, group: SupplyGroup): SurvivalForecast => {
  let projection = projectGroup(state, group)
  const limit =
    (projection.fleet?.length ?? 0) > 0
      ? BALANCE.survivalRequiredTurns
      : BALANCE.survivalForecastTurns
  const result = (turns: number, limited = false) => ({eligible: group.eligible, limited, turns})
  for (let turns = 0; turns < limit; turns += 1) {
    const before = projection
    const populations = new Map(
      before.planets
        .filter((planet) => planet.colony)
        .map((planet) => [planet.id, planet.population]),
    )
    projection = resolveTurn(before).state
    const after = mothershipFleet(projection)
    const lost =
      mothershipFleet(before).some((ship) => {
        const next = after.find((entry) => entry.shipId === ship.shipId)
        return (
          next === undefined ||
          next.population + next.children < ship.population + ship.children ||
          (ship.population + ship.children > 0 && next.shortage > 0)
        )
      }) ||
      projection.planets.some((planet) => planet.population < (populations.get(planet.id) ?? 0))
    if (lost || !connectedGroup(projection, group)) {
      return result(turns)
    }
    const {turn} = projection
    const deadline = projection.planets.some(
      (planet) =>
        planet.colony &&
        (planet.destroyAtTurn !== undefined ||
          (planet.disaster !== undefined && turn <= planet.disaster.triggersAtTurn)),
    )
    if ((projection.fleet?.length ?? 0) === 0 && !deadline && steadyEconomy(before, projection)) {
      return result(limit, true)
    }
  }
  return result(limit, true)
}
