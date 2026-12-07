import type {Building, GameState, Order, Planet} from './types'

export const isStationOrder = (order: Order): boolean =>
  order.type === 'station' ||
  (order.type === 'mothership' && !order.fromShip && order.planet !== undefined)

export const stationId = (planet: string) => `station:${planet}`
export const stationName = (planet: Pick<Planet, 'name'>) => `${planet.name} · 우주정거장`
export const stationHost = <T extends Planet>(
  state: {readonly planets: readonly T[]},
  id: string,
) =>
  id.startsWith('station:')
    ? state.planets.find(
        (planet) => planet.orbitalStation && planet.id === id.slice('station:'.length),
      )
    : undefined
export const facilityHost = <T extends Planet>(
  state: {readonly planets: readonly T[]},
  id: string,
) =>
  id.startsWith('station:')
    ? stationHost(state, id)
    : state.planets.find((planet) => planet.id === id)

export const surfaceBuildings = <T extends Building>(buildings: readonly T[]): T[] =>
  buildings.filter(({kind}) => kind !== 'shipyard')

export const siteBuildings = (planet: Planet, id: string) =>
  id === planet.id
    ? surfaceBuildings(planet.buildings)
    : planet.buildings.filter(({kind}) => kind === 'shipyard')

/** Places legacy shipyards in orbit while retaining their identities and reserved jobs. */
export const restoreOrbitalStations = (state: GameState): GameState => ({
  ...state,
  planets: state.planets.map((planet) =>
    !planet.orbitalStation &&
    planet.colony &&
    (planet.buildings.some(({kind}) => kind === 'shipyard') ||
      planet.groundConstruction?.some(
        (job) => job.kind === 'facility' && job.facility === 'shipyard',
      ))
      ? {...planet, orbitalStation: true}
      : planet,
  ),
})
