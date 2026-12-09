import {
  buildCommand,
  commandFields,
  type CommandValues,
  INITIAL_COMMAND,
} from '../../../components/command'
import {mothershipId} from '../../mothership-fleet'
import {stationId} from '../../orbital-station'
import {BALANCE} from '../../balance'
import type {GameState, Order} from '../../types'
import {expect} from 'vitest'
import {dailyEnergyInput, validCommandNumber} from '../../../components/valid-command-number'

const commandTarget = (state: GameState, order: Order): string => {
  if ('target' in order) {
    return order.target
  }
  if ('planet' in order && order.planet !== undefined) {
    return order.planet
  }
  if (order.type === 'craft' || (order.type === 'mothership' && order.fromShip)) {
    return mothershipId(state)
  }
  return order.type === 'mothership' ? stationId(state.origin.planet) : ''
}
/** A normal-input transcript; the browser still selects and submits every field. */
export const journeyCommand = (state: GameState, order: Order) => {
  if (order.type === 'respond') {
    return {choice: order.choice, order}
  }
  const values: CommandValues = {
    ...INITIAL_COMMAND,
    ...order,
    action: order.type,
    allocation: String(
      order.type === 'send'
        ? dailyEnergyInput(order.allocation ?? BALANCE.defaultHarvestEnergy)
        : INITIAL_COMMAND.allocation,
    ),
    amount: String(
      'amount' in order
        ? order.type === 'route' || order.type === 'move'
          ? dailyEnergyInput(order.amount)
          : order.amount
        : order.type === 'settle'
          ? order.population
          : Number(INITIAL_COMMAND.amount),
    ),
    change: order.type === 'manage-facility' ? order.action : INITIAL_COMMAND.change,
    craft:
      order.type === 'send'
        ? order.crafts[0]
        : 'craft' in order
          ? order.craft
          : INITIAL_COMMAND.craft,
    enabled: order.type === 'toggle-module' && !order.enabled ? 'no' : 'yes',
    target: commandTarget(state, order),
    transferResource: order.type === 'transfer' ? order.resource : INITIAL_COMMAND.transferResource,
  }
  const built = buildCommand(state, values, false, true)
  expect(built).toEqual(
    order.type === 'send'
      ? {...order, allocation: order.allocation ?? BALANCE.defaultHarvestEnergy}
      : order.type === 'mothership' && order.planet === undefined && !order.fromShip
        ? {...order, planet: stationId(state.origin.planet)}
        : order,
  )
  return {
    fields: commandFields(state, values).map((field) => {
      if (field.number !== undefined) {
        expect(
          validCommandNumber(field.number, values[field.key]),
          `${order.type}: ${field.key}`,
        ).toBe(true)
      }
      const text =
        field.number === undefined
          ? field.options.find((option) => option.value === values[field.key])?.label
          : values[field.key]
      expect(text, `${order.type}: ${field.key}`).toBeDefined()
      return {key: field.key, label: field.label, text}
    }),
    order: built,
  }
}
