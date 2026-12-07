import {FACILITIES} from './catalog'
import type {Building, GameDraft, Planet, Professions} from './types'

export const installedProfessions = (buildings: readonly Building[]): Professions => {
  const professions = {crew: 0, researcher: 0, worker: 0}
  for (const building of buildings) {
    professions[FACILITIES[building.kind].profession] += building.staff
  }
  return professions
}

export const unassignedPopulation = (planet: Planet): number =>
  Math.max(
    0,
    planet.population - Object.values(planet.professions).reduce((sum, count) => sum + count, 0),
  )

export const normalizeWorkforce = (planet: Planet): GameDraft['planets'][number] => {
  const population = planet.colony ? planet.population : 0
  const assignedCrew = installedProfessions(planet.buildings).crew
  const crew = Math.min(population, Math.max(0, planet.professions.crew - assignedCrew))
  let available = Math.floor(population - crew)
  // Keep existing jobs staffed before filling openings in facility order.
  const buildings = planet.buildings.map((building) => {
    const capacity = building.enabled ? FACILITIES[building.kind].personnel : 0
    const staff = Math.min(available, capacity, Math.floor(building.staff))
    available -= staff
    const {enabled, id, kind, level} = building
    return {enabled, id, kind, level, staff}
  })
  for (const building of buildings) {
    if (building.enabled) {
      const extra = Math.min(available, FACILITIES[building.kind].personnel - building.staff)
      available -= extra
      building.staff += extra
    }
  }
  const professions = installedProfessions(buildings)
  return {
    ...planet,
    buildings,
    groundConstruction: planet.groundConstruction?.map((job) => ({...job})),
    professions: {...professions, crew: crew + professions.crew},
    statusEffects: planet.statusEffects === undefined ? undefined : [...planet.statusEffects],
    upgrades: [...planet.upgrades],
  }
}
