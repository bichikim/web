import {freeCrew} from './crew-professions'
import {unassignedPopulation} from './facility-workforce'
import {shipJobFacility} from './production-slots'
import {SETTINGS} from './settings/current'
import type {GameState, Planet} from './types'

const buildCapacity = (population: number) =>
  Math.ceil(Math.floor(population) / SETTINGS.development.peoplePerBuild)

export const shipBuildCapacity = (state: GameState) => buildCapacity(freeCrew(state, 'population'))

export const groundBuildCapacity = (planet: Planet) => buildCapacity(unassignedPopulation(planet))

export const groundBuildJobs = (planet: Planet) =>
  (planet.groundConstruction ?? []).filter((job) => job.kind !== 'craft')

export const activeGroundBuildJobs = (planet: Planet) =>
  groundBuildJobs(planet).slice(0, groundBuildCapacity(planet))

export const activeShipBuildJobs = (state: GameState) => {
  const legacy =
    state.construction !== null && shipJobFacility(state.construction.module) !== 'shipyard'
  const capacity = Math.max(0, shipBuildCapacity(state) - Number(legacy))
  return (state.constructionJobs ?? [])
    .filter((job) => shipJobFacility(job.module) !== 'shipyard')
    .slice(0, capacity)
}
