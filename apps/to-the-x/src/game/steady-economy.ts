import {shipProduction} from './ship-production'
import {type GameState, RESOURCE_IDS, SOURCE_IDS} from './types'

/** A stationary, non-growing economy with no dwindling reserve cannot cross a later shortage threshold. */
export const steadyEconomy = (before: GameState, after: GameState): boolean => {
  if (
    before.birthPolicy !== 'maintain' ||
    before.children > 0 ||
    before.construction !== null ||
    (before.constructionJobs?.length ?? 0) > 0 ||
    before.planets.some((planet) => (planet.groundConstruction?.length ?? 0) > 0) ||
    before.training !== null ||
    before.research.active !== null ||
    before.routeTask !== null ||
    before.crafts.some((craft) => craft.status !== 'docked' && craft.status !== 'abandoned') ||
    shipProduction(before).flows.some((flow) => flow.work > 0)
  ) {
    return false
  }
  return (
    after.population === before.population &&
    after.energy >= before.energy &&
    after.garden >= before.garden &&
    RESOURCE_IDS.every((id) => after.cargo[id] >= before.cargo[id]) &&
    SOURCE_IDS.every((id) => after.sources[id] >= before.sources[id]) &&
    before.crafts.every((craft) => {
      const next = after.crafts.find((entry) => entry.id === craft.id)
      return next !== undefined && RESOURCE_IDS.every((id) => next.hold[id] >= craft.hold[id])
    }) &&
    before.planets.every((planet) => {
      const next = after.planets.find((entry) => entry.id === planet.id)
      return (
        next !== undefined &&
        next.population === planet.population &&
        RESOURCE_IDS.every((id) => next.warehouse[id] >= planet.warehouse[id]) &&
        SOURCE_IDS.every(
          (id) =>
            next.deposits[id] >= planet.deposits[id] && next.sources[id] >= planet.sources[id],
        )
      )
    })
  )
}
