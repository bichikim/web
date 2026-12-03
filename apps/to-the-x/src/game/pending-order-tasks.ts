import {mothershipId, selectMothership} from './mothership-fleet'
import {isStationOrder} from './orbital-station'
import type {OrderPreview} from './orders'
import {taskProgress} from './task-progress'

export const pendingOrderTasks = ({after, before, order}: OrderPreview) => {
  if (before === after || order.type === 'warp' || order.type === 'task-control') {
    return undefined
  }
  if (order.type === 'mothership' && !order.fromShip) {
    const added = after.fleet?.find(
      (ship) => !before.fleet?.some((entry) => entry.shipId === ship.shipId),
    )
    if (added !== undefined) {
      return {
        ids: ['mothership'],
        ship: added.shipId,
        state: selectMothership(after, added.shipId)!,
      }
    }
  }
  const ship = isStationOrder(order) ? mothershipId(before) : (order.ship ?? mothershipId(before))
  const prior = selectMothership(before, ship)
  const next = selectMothership(after, ship)
  if (prior === null || next === null) {
    return undefined
  }
  const existing = new Set(taskProgress(prior).map(({id}) => id))
  const ids = taskProgress(next)
    .filter(({id}) => !existing.has(id))
    .map(({id}) => id)
  return ids.length === 0 ? undefined : {ids, ship, state: next}
}
