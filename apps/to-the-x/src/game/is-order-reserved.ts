import type {GameState, Order} from './types'

/** One-shot event responses and system analyses cannot be reserved twice in the same turn. */
export const isOrderReserved = (state: Pick<GameState, 'orders'>, order: Order): boolean => {
  switch (order.type) {
    case 'analyze':
      return state.orders.some((entry) => entry.type === 'analyze' && entry.target === order.target)
    case 'respond-exploration':
      return state.orders.some(
        (entry) => entry.type === 'respond-exploration' && entry.event === order.event,
      )
    default:
      return false
  }
}
