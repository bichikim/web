import {SETTINGS} from './settings/current'
import {mothershipId, selectMothership} from './mothership-fleet'
import {BALANCE} from './balance'
import type {GameState, Order} from './types'
export interface OrderEnergy {
  readonly immediate: number
  readonly perTurn: number
}
export const COMMAND_ENERGY = SETTINGS.commands
export const shipWorkEnergy = (module: string): number =>
  module === 'mothership' ? SETTINGS.mothershipBuild.energyPerTurn : BALANCE.workEnergy
const FIXED = {
  abandon: 0,
  analyze: COMMAND_ENERGY.analyze,
  birth: 0,
  'dismantle-module': COMMAND_ENERGY.demolish,
  priority: 0,
  reclaim: COMMAND_ENERGY.surface,
  repair: BALANCE.repairEnergy,
  research: BALANCE.instructionEnergy,
  restore: COMMAND_ENERGY.surface,
  return: BALANCE.instructionEnergy,
  settle: BALANCE.settlementEnergy,
  'task-control': 0,
  'toggle-module': 0,
  train: BALANCE.instructionEnergy,
  transfer: BALANCE.instructionEnergy,
} as const
const MANAGEMENT = {
  demolish: COMMAND_ENERGY.demolish,
  disable: 0,
  enable: 0,
  upgrade: BALANCE.buildEnergy,
}
const RESPONSES = {assist: 0, engage: BALANCE.salvageCost, leave: 0, study: BALANCE.repairEnergy}
/** Command startup and explicitly assigned continuing work, separate from already paid facility upkeep. */
export const orderEnergy = (state: GameState, order: Order): OrderEnergy => {
  if (order.ship !== undefined && order.ship !== mothershipId(state)) {
    const selected = selectMothership(state, order.ship)
    if (selected !== null) {
      return orderEnergy(selected, order)
    }
  }
  switch (order.type) {
    case 'route':
    case 'move':
      return {immediate: 0, perTurn: order.amount}
    case 'warp':
      return {immediate: BALANCE.warpStartEnergy, perTurn: 0}
    case 'mothership':
      return {immediate: 0, perTurn: SETTINGS.mothershipBuild.energyPerTurn}
    case 'module':
    case 'craft':
      return {immediate: 0, perTurn: BALANCE.workEnergy}
    case 'facility':
    case 'station':
      return {immediate: 0, perTurn: SETTINGS.development.facilityEnergy}
    case 'manage-facility':
      return order.action === 'upgrade'
        ? {immediate: 0, perTurn: SETTINGS.development.facilityEnergy}
        : {immediate: MANAGEMENT[order.action], perTurn: 0}
    case 'respond-exploration':
      return {immediate: 0, perTurn: 0}
    case 'respond':
      return {immediate: RESPONSES[order.choice], perTurn: 0}
    case 'send': {
      const count = order.partial
        ? state.crafts.filter(
            (craft) =>
              order.crafts.includes(craft.id) &&
              craft.status === 'docked' &&
              craft.role === (order.job === 'survey' ? 'scout' : 'miner'),
          ).length
        : order.crafts.length
      return {immediate: count * BALANCE.instructionEnergy, perTurn: 0}
    }
    default:
      return {immediate: FIXED[order.type], perTurn: 0}
  }
}
