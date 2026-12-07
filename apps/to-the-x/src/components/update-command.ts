import type {GameState} from '../game/types'
import {dailyEnergyInput} from './valid-command-number'
import type {CommandValues} from './command'

const DEFAULT_QUANTITY = 8
const defaultAmount = (action: string): string => {
  if (action === 'route' || action === 'move') {
    return String(dailyEnergyInput(DEFAULT_QUANTITY))
  }
  return action === 'settle' ? '30' : String(DEFAULT_QUANTITY)
}

export const updateCommand = (
  values: CommandValues,
  key: keyof CommandValues,
  value: string,
  state: GameState,
): CommandValues => ({
  ...values,
  [key]: value,
  ...(key === 'action'
    ? {
        amount: defaultAmount(value),
      }
    : {}),
  ...(key === 'job'
    ? {
        craft:
          values.craft === 'all' ||
          state.crafts.some(
            (craft) =>
              craft.id === values.craft && craft.role === (value === 'survey' ? 'scout' : 'miner'),
          )
            ? values.craft
            : (state.crafts.find(
                (craft) =>
                  craft.status === 'docked' &&
                  craft.role === (value === 'survey' ? 'scout' : 'miner'),
              )?.id ?? ''),
      }
    : {}),
})
