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
export const MAX_ROOMS = 256
const ROOM_LIFETIME_MS = 43_200_000
export const WAITING_ROOM_LIFETIME_MS = 300_000
export const MAX_WAITING_PER_CALLER = 8
export const MAX_ROOMS_PER_CALLER = 24

function hasPlayerStream(room: Room): boolean {
  return SIDES.some((side) => room.peers[side].size > 0)
}

function idleFor(room: Room, now: number, duration: number): boolean {
  return (
    now - room.lastActiveAt > duration &&
    !hasPlayerStream(room) &&
    SIDES.every((side) => !hasActiveAgent(room, room.seats.controller(side), now))
  )
}

function expired(room: Room, now: number): boolean {
  const played = room.history.length > 0 || room.replays.available
  return idleFor(room, now, played ? ROOM_LIFETIME_MS : WAITING_ROOM_LIFETIME_MS)
}

export function roomExpiry(room: Room): number {
  const retention =
    room.history.length > 0 || room.replays.available ? ROOM_LIFETIME_MS : WAITING_ROOM_LIFETIME_MS
  return (
    Math.max(
      room.lastActiveAt,
      ...room.agents.values(),
      ...[...room.leases.values()].filter(({token}) => token !== null).map(({expires}) => expires),
    ) + retention
  )
}

export const makeCode = (): string =>
  Array.from(randomBytes(CODE_LENGTH), (byte) => ALPHABET[byte % ALPHABET.length]).join('')

export function newRoom(code: string, now: number, creator: string, readTime = Date.now): Room {
  return {
    agents: new Map(),
    changes: new RoomChanges(),
    code,
    creator,
    duel: createDuel(),
    handoffs: {},
    history: [],
    lastActiveAt: now,
    lastProgressAt: now,
    leases: new Map(),
    match: 1,
    orders: {},
    peers: {opponent: new Map(), wizard: new Map()},
    pending: new Set(),
    readTime,
    replays: new ReplayArchive(),
    revision: 0,
    scripts: {},
    seats: new RoomSeats(code),
    strategies: {},
    watchers: new Set(),
    watchKey: randomBytes(WATCH_KEY_BYTES).toString('base64url'),
  }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>()

  constructor(readonly readTime = Date.now) {}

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
    let retained = 0
    for (const room of this.rooms.values()) {
      if (room.creator === caller && !expired(room, now)) {
        retained += 1
        waiting += Number(!room.seats.claimed('opponent'))
      }
    }
    return waiting >= MAX_WAITING_PER_CALLER || retained >= MAX_ROOMS_PER_CALLER
  }

  create(now: number, creator = ''): RoomTicket | null {
    this.prune(now)
    if (this.rooms.size >= MAX_ROOMS && !this.reclaimInactiveRoom(now)) {
      return null
    }

    let code = makeCode()
    while (this.rooms.has(code)) {
      code = makeCode()
    }

    const room = newRoom(code, now, creator, this.readTime)
    const host = room.seats.handoff('wizard')
    this.rooms.set(code, room)
    return host
  }

  private prune(now: number): void {
    for (const room of this.rooms.values()) {
      if (expired(room, now)) {
        this.remove(room)
      }
    }
  }

  private reclaimInactiveRoom(now: number): boolean {
    const oldest =
      this.oldestRoom('lastActiveAt', (room) => idleFor(room, now, WAITING_ROOM_LIFETIME_MS)) ??
      this.oldestRoom(
        'lastProgressAt',
        (room) => now - room.lastProgressAt > WAITING_ROOM_LIFETIME_MS && !hasPlayerStream(room),
      )
    if (oldest === undefined) {
      return false
    }
    this.remove(oldest)
    return true
  }

  private oldestRoom(
    timestamp: 'lastActiveAt' | 'lastProgressAt',
    eligible: (room: Room) => boolean,
  ): Room | undefined {
    let oldest: Room | undefined
    for (const room of this.rooms.values()) {
      if (eligible(room) && (oldest === undefined || room[timestamp] < oldest[timestamp])) {
        oldest = room
      }
    }
    return oldest
  }

  private remove(room: Room): void {
    this.rooms.delete(room.code)
    room.changes.publish()
    for (const watcher of room.watchers) {
      watcher.close()
    }
    room.watchers.clear()
  }
}
