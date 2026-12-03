import {MODULES} from './catalog'
import {developmentDemand} from './development-demand'
import type {GameState, ModuleId, Resources} from './types'
import {SETTINGS} from './settings/current'
/** Two basic modules per kind; further concentration and structural expansion cost more. */
export const moduleCost = (
  state: Pick<GameState, 'modules' | 'sections'>,
  module: ModuleId | 'section',
): Partial<Resources> => {
  const count = module === 'section' ? state.sections : state.modules[module]
  const base =
    module === 'section' ? {metal: SETTINGS.development.sectionMetal} : MODULES[module].cost
  const tier = module === 'section' ? count : count - SETTINGS.development.basicModuleCount + 2
  const demand = developmentDemand(Math.max(1, tier))
  return Object.fromEntries(
    Object.entries(base).map(([id, amount]) => [id, Math.ceil(amount * demand.materials)]),
  )
}
