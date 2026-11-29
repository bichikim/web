import {randomBytes} from 'node:crypto'
import {createDuel} from '../duel/resolve-phase'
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

  create(now: number): RoomTicket | null {
    this.prune(now)
    if (this.rooms.size >= MAX_ROOMS) {
      return null
    }

    let code = makeCode()
    while (this.rooms.has(code)) {
      code = makeCode()
    }

    const room: Room = {
      agents: new Set(),
      changes: new RoomChanges(),
      code,
      created: now,
      duel: createDuel(),
      handoffs: {},
      history: [],
      match: 1,
      orders: {},
      peers: {opponent: new Map(), wizard: new Map()},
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
      if (
        now - room.created > ROOM_LIFETIME_MS &&
        !room.peers.wizard.size &&
        !room.peers.opponent.size
      ) {
        this.rooms.delete(code)
        for (const watcher of room.watchers) {
          watcher.close()
        }
        room.watchers.clear()
      }
    }
  }
}
