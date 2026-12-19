import {ReplayArchive} from './replay'
import {RoomChanges} from './room-changes'
import {RoomSeats} from './room-seats'
import {type Room} from './types'

export function saveRoom({
  agents,
  changes,
  code,
  creator,
  duel,
  handoffs,
  history,
  lastActiveAt,
  lastProgressAt,
  leases,
  match,
  orders,
  replays,
  revision,
  scripts,
  seats,
  strategies,
  watchKey,
}: Room) {
  return {
    agents: [...agents],
    code,
    creator,
    cursor: changes.cursor,
    duel,
    handoffs,
    history,
    lastActiveAt,
    lastProgressAt,
    leases: [...leases],
    match,
    orders,
    replays: replays.records(),
    revision,
    scripts,
    seats: seats.save(),
    strategies,
    watchKey,
  }
}

export type SavedRoom = ReturnType<typeof saveRoom>

export function restoreRoom(
  {agents, cursor, leases, replays, seats, ...data}: SavedRoom,
  readTime = Date.now,
): Room {
  return {
    ...data,
    agents: new Map(agents),
    changes: new RoomChanges(cursor),
    leases: new Map(leases),
    peers: {opponent: new Map(), wizard: new Map()},
    pending: new Set(),
    readTime,
    replays: new ReplayArchive(replays),
    seats: new RoomSeats(data.code, seats),
    watchers: new Set(),
  }
}
