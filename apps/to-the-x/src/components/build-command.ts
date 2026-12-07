import {mothershipId} from '../game/mothership-fleet'
import {isProductionModule} from '../game/production-slots'
import type {GameState, ModuleId, Order, SystemId} from '../game/types'
import {monthlyEnergyInput} from './valid-command-number'
import type {CommandValues} from './command'
const buildFacilityCommand = (values: CommandValues): Order => {
  const {target} = values
  switch (values.action) {
    case 'facility':
      return {facility: values.facility, planet: target, type: 'facility'}
    case 'manage-facility':
      return {
        action: values.change,
        building: values.building,
        planet: target,
        type: 'manage-facility',
      }
    default:
      return {type: 'repair'}
  }
}
const buildDevelopmentCommand = (values: CommandValues): Order => {
  const {target} = values
  const amount = Number(values.amount)
  switch (values.action) {
    case 'dismantle-module':
      return {
        module: values.module === 'section' ? 'academy' : (values.module as ModuleId),
        type: 'dismantle-module',
      }
    case 'train':
      return {amount, source: values.source, target: values.profession, type: 'train'}
    case 'transfer':
      return {
        amount,
        direction: values.direction,
        planet: target,
        resource: values.transferResource,
        type: 'transfer',
      }
    case 'toggle-module':
      return {
        enabled: values.enabled === 'yes',
        module: values.module === 'section' ? 'academy' : (values.module as ModuleId),
        type: 'toggle-module',
      }
    case 'settle':
      return {planet: target, population: amount, type: 'settle'}
    case 'research':
      return {research: values.research, type: 'research'}
    case 'repair':
      return {type: 'repair'}
    case 'reclaim':
      return {planet: target, type: 'reclaim'}
    case 'station':
      return {planet: target, type: 'station'}
    case 'restore':
      return {planet: target, type: 'restore'}
    case 'priority':
      return {
        module: values.module === 'section' ? 'habitat' : (values.module as ModuleId),
        type: 'priority',
      }
    case 'birth':
      return {policy: values.policy, type: 'birth'}
    default:
      return buildFacilityCommand(values)
  }
}
export const buildCommand = (
  state: GameState,
  values: CommandValues,
  force: boolean,
  sustainable: boolean,
): Order => {
  const amount = Number(values.amount)
  const {target} = values
  if (values.action === 'send') {
    return {
      allocation: monthlyEnergyInput(Number(values.allocation)),
      crafts:
        values.craft === 'all'
          ? state.crafts
              .filter(
                (craft) =>
                  craft.status === 'docked' &&
                  (values.job === 'survey' ? craft.role === 'scout' : craft.role === 'miner'),
              )
              .map((craft) => craft.id)
          : [values.craft],
      job: values.job,
      partial: false,
      planet: target,
      sustainable,
      type: 'send',
    }
  }
  switch (values.action) {
    case 'mothership':
      return target === mothershipId(state)
        ? {fromShip: true, type: 'mothership'}
        : {type: 'mothership', ...(target === '' ? {} : {planet: target})}
    case 'analyze':
      return {target: target as SystemId, type: 'analyze'}
    case 'route':
      return {amount: monthlyEnergyInput(amount), target: target as SystemId, type: 'route'}
    case 'warp':
      return {force, target: target as SystemId, type: 'warp'}
    case 'move':
      return {amount: monthlyEnergyInput(amount), planet: target, type: 'move'}
    case 'return':
      return {
        craft: state.crafts.some((craft) => craft.id === target) ? target : values.craft,
        type: 'return',
      }
    case 'abandon':
      return {
        craft: state.crafts.some((craft) => craft.id === target) ? target : values.craft,
        type: 'abandon',
      }
    case 'module': {
      const [module, slot] = values.module.split(':')
      return slot === undefined || !isProductionModule(module)
        ? {module: values.module as ModuleId | 'section', type: 'module'}
        : {module, slot: Number(slot), type: 'module'}
    }
    case 'craft':
      return {
        role: values.role,
        type: 'craft',
        ...(target === '' || target === mothershipId(state) ? {} : {planet: target}),
      }
    default:
      return buildDevelopmentCommand(values)
  }
}
