import {randomBytes} from 'node:crypto'
import {createDuel} from '../duel/resolve-phase'
import {SIDES} from '../duel/types'
import {hasActiveAgent} from './agent-presence'
import {type RoomTicket} from './protocol'
import {ReplayArchive} from './replay'
import {RoomChanges} from './room-changes'
import {RoomSeats} from './room-seats'
import {type Room} from './types'

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_LENGTH = 6
const WATCH_KEY_BYTES = 24
const MAX_ROOMS = 256
const ROOM_LIFETIME_MS = 43_200_000
const WAITING_ROOM_LIFETIME_MS = 300_000
const CALLER_WINDOW_MS = 60_000
const MAX_WAITING_PER_CALLER = 8
const MAX_RECENT_PER_CALLER = 32

function expired(room: Room, now: number): boolean {
  const lifetime = room.seats.claimed('opponent') ? ROOM_LIFETIME_MS : WAITING_ROOM_LIFETIME_MS
  return (
    now - room.created > lifetime &&
    SIDES.every(
      (side) => !room.peers[side].size && !hasActiveAgent(room, room.seats.controller(side), now),
    )
  )
}

const makeCode = (): string =>
  Array.from(randomBytes(CODE_LENGTH), (byte) => ALPHABET[byte % ALPHABET.length]).join('')

export class Rooms {
  private readonly rooms = new Map<string, Room>()

  get(code: string): Room | undefined {
    return this.rooms.get(code)
  }

  findByWatchKey(key: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (room.watchKey === key) {
        return room
      }
    }
    return undefined
  }

  atCallerLimit(caller: string, now: number): boolean {
    let waiting = 0
    let recent = 0
    for (const room of this.rooms.values()) {
      if (room.creator === caller) {
        waiting += Number(!room.seats.claimed('opponent') && !expired(room, now))
        recent += Number(now - room.created < CALLER_WINDOW_MS)
      }
    }
    return waiting >= MAX_WAITING_PER_CALLER || recent >= MAX_RECENT_PER_CALLER
  }

  create(now: number, creator = ''): RoomTicket | null {
    this.prune(now)
    if (this.rooms.size >= MAX_ROOMS) {
      return null
    }

    let code = makeCode()
    while (this.rooms.has(code)) {
      code = makeCode()
    }

    const room: Room = {
      agents: new Map(),
      changes: new RoomChanges(),
      code,
      created: now,
      creator,
      duel: createDuel(),
      handoffs: {},
      history: [],
      match: 1,
      orders: {},
      peers: {opponent: new Map(), wizard: new Map()},
      pending: new Set(),
      replays: new ReplayArchive(),
      revision: 0,
      scripts: {},
      seats: new RoomSeats(code),
      strategies: {},
      watchers: new Set(),
      watchKey: randomBytes(WATCH_KEY_BYTES).toString('base64url'),
    }
    const host = room.seats.handoff('wizard')
    this.rooms.set(code, room)
    return host
  }

  private prune(now: number): void {
    for (const [code, room] of this.rooms) {
      if (expired(room, now)) {
        this.rooms.delete(code)
        for (const watcher of room.watchers) {
          watcher.close()
        }
        room.watchers.clear()
      }
    }
  }
}
