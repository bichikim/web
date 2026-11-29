import {BALANCE} from './balance'

export const populationMinimum = (habitat: number): number =>
  Math.ceil(BALANCE.colonyMinimum / habitat)
