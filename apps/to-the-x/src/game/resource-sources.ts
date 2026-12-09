import {mothershipFleet, mothershipId, selectMothership} from './mothership-fleet'
import {colonyOutput} from './facilities'
import {advanceCrafts} from './crafts'
import {shipProduction} from './ship-production'
import {referenceResourceAnchor, resourceAccess} from './resource-access'
import {copyGame, spendableEnergy} from './state'
import type {GameState, Planet, ResourceId} from './types'

export type SourceResource = ResourceId | 'population' | 'energy'
export interface ResourceSource {
  readonly id: string
  readonly name: string
  readonly amount: number
  readonly production: number
  readonly consumption?: number
  readonly available: boolean
}
const hasSource = (source: ResourceSource) =>
  source.amount > 0 || source.production > 0 || source.consumption !== undefined

const gathered = (planet: Planet, after: Planet | undefined, resource: SourceResource): number =>
  after !== undefined &&
  (resource === 'metal' || resource === 'food' || resource === 'energy-source')
    ? Math.max(0, planet.deposits[resource] - after.deposits[resource])
    : 0
interface PlanetSourceContext {
  readonly after?: Planet
  readonly available: boolean
  readonly energy?: number
}

const planetSource = (
  state: GameState,
  planet: Planet,
  resource: SourceResource,
  context: PlanetSourceContext,
): ResourceSource => {
  const output = colonyOutput(planet)
  const owned =
    planet.colony || (planet.id === state.origin.planet && state.turn <= state.homeDeadline)
  switch (resource) {
    case 'population':
      return {
        amount: owned ? planet.population : 0,
        available: context.available,
        id: planet.id,
        name: planet.name,
        production: 0,
      }
    case 'energy':
      return {
        amount: context.energy ?? 0,
        available: context.energy !== undefined,
        consumption: owned ? output.generation - output.energy : undefined,
        id: planet.id,
        name: planet.name,
        production: owned ? output.generation : 0,
      }
    case 'alloy':
    case 'consumables':
    case 'metal':
    case 'food':
    case 'energy-source':
    case 'rare':
      return {
        amount: owned ? planet.warehouse[resource] : 0,
        available: context.available,
        id: planet.id,
        name: planet.name,
        production:
          gathered(planet, context.after, resource) +
          (owned ? (output.produced[resource] ?? 0) : 0),
      }
  }
}
/** All actual stock and production locations; availability follows the reference ship's supply network. */
export const resourceSources = (
  state: GameState,
  resource: SourceResource,
  access = resourceAccess(state, referenceResourceAnchor(state)),
): readonly ResourceSource[] => {
  if (resource === 'rare') {
    return []
  }
  const preview = state.crafts.some((craft) => craft.status === 'working' && craft.job === resource)
    ? copyGame(state)
    : null
  if (preview !== null) {
    advanceCrafts(preview)
  }
  const bases = new Set(access.bases.map(({id}) => id))
  const connected = new Set(access.ships.map(mothershipId))
  const planets = state.planets
    .map((planet, index) =>
      planetSource(state, planet, resource, {
        after: preview?.planets[index],
        available: bases.has(planet.id),
        energy: access.energySite === planet.id ? access.energy : undefined,
      }),
    )
    .filter(hasSource)
  const ships = mothershipFleet(state)
    .filter((ship) => ship.mothership.kind === 'ready' && ship.hull > 0)
    .map((ship) => {
      const local = selectMothership(state, ship.shipId)!
      const amount =
        resource === 'population'
          ? ship.population + ship.children
          : resource === 'energy'
            ? spendableEnergy(local)
            : ship.cargo[resource]
      const production =
        resource === 'energy'
          ? ship.generated
          : resource === 'population'
            ? 0
            : shipProduction(local).flows.reduce(
                (sum, flow) => sum + (flow.produced[resource] ?? 0),
                0,
              )
      return {
        amount,
        available:
          resource === 'energy' ? access.energySite === ship.shipId : connected.has(ship.shipId),
        consumption: resource === 'energy' ? ship.upkeep : undefined,
        id: ship.shipId,
        name: ship.shipName,
        production,
      }
    })
    .filter(hasSource)
  return [...ships, ...planets]
}
