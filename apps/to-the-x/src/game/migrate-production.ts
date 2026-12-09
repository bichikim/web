import {buildingSpace, createBuildings} from './facilities'
import type {GameState, MothershipState} from './types'

const removeConstructionModule = <T extends MothershipState>(ship: T): T => {
  const {construction, constructionJobs, productionLevels} = ship
  const obsolete = new Set(
    constructionJobs?.filter(({module}) => module === 'construction-yard').map(({id}) => id),
  )
  if (construction?.module === 'construction-yard') {
    obsolete.add('construction')
  }
  const levels = productionLevels?.shipyard
  return {
    ...ship,
    construction: construction?.module === 'construction-yard' ? null : construction,
    constructionJobs: constructionJobs?.filter(({id}) => !obsolete.has(id)),
    damaged: ship.damaged.filter((id) => id !== 'construction-yard'),
    disabled: ship.disabled.filter((id) => id !== 'construction-yard'),
    modules: {...ship.modules, 'construction-yard': 0},
    paused: ship.paused.filter((id) => id !== 'construction-yard'),
    pausedTasks: ship.pausedTasks.filter((id) => !obsolete.has(id)),
    priority: ship.priority.filter((id) => id !== 'construction-yard'),
    productionLevels: levels === undefined ? undefined : {shipyard: levels},
  }
}

export const removeConstructionYards = (state: GameState): GameState => ({
  ...removeConstructionModule(state),
  fleet: state.fleet?.map(removeConstructionModule),
})

export const migrateProduction = (state: GameState): GameState => ({
  ...state,
  planets: state.planets.map((planet) => {
    if (!planet.colony) {
      return planet
    }
    const missing = {
      shipyard: Number(
        planet.id === state.origin.planet &&
          !planet.buildings.some(({kind}) => kind === 'shipyard'),
      ),
    }
    const additions = createBuildings(planet.id, missing)
    const jobs = additions.reduce((sum, building) => sum + building.staff, 0)
    const free =
      planet.population -
      Object.values(planet.professions).reduce((total, value) => total + value, 0)
    const staff = jobs <= free ? jobs : 0
    const buildings = [
      ...planet.buildings,
      ...additions.map((building) => ({...building, staff: staff > 0 ? building.staff : 0})),
    ]
    const space = Math.max(planet.space, buildingSpace({buildings}))
    return {
      ...planet,
      buildings,
      maxSpace: Math.max(planet.maxSpace, space),
      professions: {...planet.professions, worker: planet.professions.worker + staff},
      space,
    }
  }),
})
