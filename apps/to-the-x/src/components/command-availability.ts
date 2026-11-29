import {availableActions} from '../game/available-actions'
import {executeOrder} from '../game/orders'
import {isOrderReserved} from '../game/is-order-reserved'
import {minOrderAmount} from '../game/order-amount'
import {currentSystem} from '../game/state'
import type {GameState, Order} from '../game/types'
import {buildCommand} from './build-command'
import {dailyEnergyInput} from './valid-command-number'
import {planetCommand, systemCommand, yardCommand} from './command-scope'
import {targetOptions} from './command-target-options'
import type {CommandField, CommandValues} from './command'

export const availableCommandTypes = (
  state: GameState,
  types: readonly Order['type'][],
): ReadonlySet<string> => {
  const ship = new Set([
    ...availableActions(state, 'ship'),
    ...state.planets
      .filter((planet) => planet.system === currentSystem(state))
      .flatMap((planet) => availableActions(state, planet.id)),
  ])
  return new Set(
    types.filter((type) =>
      yardCommand(type) || planetCommand(type) || systemCommand(type)
        ? targetOptions(state, type).length > 0
        : ship.has(type),
    ),
  )
}
const canExecute = (state: GameState, values: CommandValues): boolean => {
  const minimal = {...values, allocation: String(dailyEnergyInput(1)), amount: '1'}
  const order = buildCommand(state, minimal, false, true)
  const amount = minOrderAmount(state, order)
  const candidate =
    order.type === 'settle'
      ? {...order, population: amount}
      : 'amount' in order
        ? {...order, amount}
        : order
  return !isOrderReserved(state, candidate) && executeOrder(state, candidate, 'preview').ok
}
const hasCompletion = (
  state: GameState,
  values: CommandValues,
  remaining: readonly CommandField[],
): boolean => {
  const [field, ...following] = remaining
  if (field === undefined) {
    return canExecute(state, values)
  }
  if (field.number !== undefined) {
    return hasCompletion(state, values, following)
  }
  const options = field.key === 'enabled' ? [{value: 'yes'}, {value: 'no'}] : field.options
  return options.some((option) =>
    hasCompletion(state, {...values, [field.key]: option.value}, following),
  )
}
/** Keeps a categorical choice when some completion of its later fields passes engine preview. */
export const filterCommandParameters = (
  state: GameState,
  values: CommandValues,
  fields: readonly CommandField[],
): readonly CommandField[] =>
  fields.map((field, index) =>
    field.key === 'action' || field.key === 'target' || field.number !== undefined
      ? field
      : {
          ...field,
          options: field.options.filter((option) =>
            hasCompletion(state, {...values, [field.key]: option.value}, fields.slice(index + 1)),
          ),
        },
  )
