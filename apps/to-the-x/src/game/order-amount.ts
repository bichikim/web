import {BALANCE} from './balance'
import {executeOrder} from './orders'
import type {GameState, Order} from './types'
import {populationMinimum} from './population-minimum'
const SEARCH_PARTITIONS = 2
export const minOrderAmount = (state: GameState, order: Order): number =>
  order.type === 'settle'
    ? populationMinimum(state.planets.find((planet) => planet.id === order.planet)?.habitat ?? 1)
    : 1
/** Numeric commands are bounded monotonically by stock, personnel, capacity or energy. */
export const maxOrderAmount = (state: GameState, order: Order): number => {
  if (!('amount' in order) && order.type !== 'settle') {
    return 0
  }
  const candidate = (amount: number): Order =>
    order.type === 'settle' ? {...order, population: amount} : {...order, amount}
  let lower = minOrderAmount(state, order)
  let upper = BALANCE.maxOrderAmount
  if (lower > upper || !executeOrder(state, candidate(lower), 'preview').ok) {
    return 0
  }
  while (lower < upper) {
    const middle = lower + Math.ceil((upper - lower) / SEARCH_PARTITIONS)
    if (executeOrder(state, candidate(middle), 'preview').ok) {
      lower = middle
    } else {
      upper = middle - 1
    }
  }
  return lower
}
