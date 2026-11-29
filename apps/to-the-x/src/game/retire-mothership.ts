import {EMPTY_RESOURCES, EMPTY_SOURCES} from './catalog'
import {record} from './state'
import type {GameDraft} from './types'
export const retireMothership = (state: GameDraft): void => {
  if (state.hull <= 0 && state.mothership.kind === 'ready') {
    state.population = 0
    state.children = 0
    state.professions = {crew: 0, researcher: 0, worker: 0}
    state.construction = null
    state.constructionJobs = undefined
    state.training = null
    state.recoveryProgress = 0
    const [base] = state.planets
      .filter((planet) => planet.colony && planet.population > 0)
      .sort((first, second) => second.population - first.population)
    if (base !== undefined) {
      state.location = {kind: 'orbit', planet: base.id, system: base.system}
      state.mothership = {kind: 'unbuilt'}
      state.modules = Object.fromEntries(
        Object.keys(state.modules).map((id) => [id, 0]),
      ) as GameDraft['modules']
      state.productionLevels = undefined
      state.sections = 0
      state.cargo = {...EMPTY_RESOURCES}
      state.sources = {...EMPTY_SOURCES}
      state.garden = 0
      state.crafts = []
      state.paused = []
      state.damaged = []
      state.disabled = []
      state.routeTask = null
      state.event = null
      record(state, '모함을 잃었다. 남은 거점에서 여정을 이어간다.', 'warning')
    }
  }
}
