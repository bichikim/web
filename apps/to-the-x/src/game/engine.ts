export {orderEnergy, type OrderEnergy} from './order-energy'
export {activeTasks, type ActiveTask} from './active-tasks'
export {taskActions} from './task-actions'
import {commandSchema} from './command-schema'
import {queueOrder} from './orders'
import type {GameResult, GameState} from './types'
export {createGame, type CreateGameOptions} from './create'
export {advanceTurn} from './turn'
export {decodeSave, encodeSave} from './save'
export {
  cancelOrder,
  previewOrders,
  projectOrders,
  type OrderPreview,
  type OrderProjection,
} from './orders'
export {survivalStatus} from './survival-status'
export {availableActions} from './available-actions'
export type {GameState, GameResult, Order, Failure} from './types'

/** Validates untrusted command data before reserving it; rejected commands leave the snapshot unchanged. */
export const planOrder = (state: GameState, command: unknown): GameResult => {
  const parsed = commandSchema.safeParse(command)
  if (!parsed.success) {
    return {ok: false, reason: 'unavailable'}
  }
  return queueOrder(state, parsed.data)
}
