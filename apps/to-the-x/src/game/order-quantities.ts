import type {Order} from './types'

interface QuantityRange {
  readonly minimum: number
  readonly step: number
  readonly count: number
}
const sequence = (range: QuantityRange): readonly number[] =>
  Array.from({length: range.count}, (_, index) => range.minimum + index * range.step)
const WORK = [1, ...sequence({count: 5, minimum: 4, step: 4})]
const MINIMUM_CARGO = 4
const TRANSFER = [
  1,
  MINIMUM_CARGO,
  ...sequence({count: 6, minimum: 10, step: 10}),
  ...sequence({count: 2, minimum: 100, step: 100}),
]
const TRAINING = [1, 2, ...sequence({count: 2, minimum: 5, step: 5})]
export const orderQuantities = (action: Order['type']): readonly number[] => {
  switch (action) {
    case 'train':
      return TRAINING
    case 'transfer':
      return TRANSFER
    default:
      return WORK
  }
}
