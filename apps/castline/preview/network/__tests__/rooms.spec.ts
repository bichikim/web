import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {resolvePhase} from '../../duel/resolve-phase'
import {createOrderPlacement} from '../room-orders'
import {connect} from '../room-stream'
import {Rooms} from '../rooms'
import {type Room} from '../types'

const started = Date.UTC(2026, 0, 1)
const lifetime = 12 * 60 * 60 * 1000
const expires = started + lifetime
const waitingLifetime = 5 * 60 * 1000

function createRoom(readTime = () => started) {
  const rooms = new Rooms(readTime)
  const host = rooms.create(started)
  const room = host === null ? undefined : rooms.get(host.code)
  if (!host || !room) {
    throw new Error('The first room should be available.')
  }
  return {host, room, rooms}
}

function recordPhase(room: Room): void {
  const before = room.duel
  const result = resolvePhase(before, null, null)
  if (!result.ok) {
    throw new Error(result.message)
  }
  room.history.push({packet: {after: result.duel, before, events: result.events}, scripts: {}})
  room.duel = result.duel
}

describe('Rooms', () => {
  it('should create a room with a controlling host and resolve its public watch key', () => {
    const {host, room, rooms} = createRoom()
    expect(host.side).toBe('wizard')
    expect(room.seats.canControl(host)).toBe(true)
    expect(rooms.findByWatchKey(room.watchKey)).toBe(room)
  })

  it('should preserve played rooms until the full inactivity boundary', () => {
    const {room, rooms} = createRoom()
    room.seats.join('opponent')
    recordPhase(room)
    expect(rooms.create(expires)).not.toBeNull()
    expect(rooms.get(room.code)).toBe(room)

    expect(rooms.create(expires + 1)).not.toBeNull()
    expect(rooms.findByWatchKey(room.watchKey)).toBeUndefined()
  })

  it('should keep a connected room and give it recovery time after its players disconnect', () => {
    let now = started
    const {host, room, rooms} = createRoom(() => now)
    const guest = room.seats.join('opponent')
    if (guest === null) {
      throw new Error('Expected the opponent to join.')
    }
    const connections = [host, guest].map((seat) => {
      const response = new ServerResponse(new IncomingMessage(new Socket()))
      expect(connect(response, room, seat)).toBe(true)
      return response
    })
    now += waitingLifetime + 1
    rooms.create(now)
    expect(rooms.findByWatchKey(room.watchKey)).toBe(room)
    for (const response of connections) {
      response.emit('close')
    }
    expect(rooms.create(now + waitingLifetime)).not.toBeNull()
    expect(rooms.findByWatchKey(room.watchKey)).toBe(room)
    expect(rooms.create(now + waitingLifetime + 1)).not.toBeNull()
    expect(rooms.findByWatchKey(room.watchKey)).toBeUndefined()
  })

  it('should reclaim the oldest idle room at capacity while preserving an active room', () => {
    const {room: idle, rooms} = createRoom()
    recordPhase(idle)
    const activeTicket = rooms.create(started)
    const activeRoom = activeTicket === null ? undefined : rooms.get(activeTicket.code)
    if (!activeTicket || !activeRoom) {
      throw new Error('Expected another room for an active player.')
    }
    activeRoom.peers.wizard.set({close: vi.fn(), send: vi.fn()}, activeTicket.token)
    const now = started + waitingLifetime + 1
    const fresh = Array.from({length: 254}, () => rooms.create(now))
    expect(fresh).not.toContain(null)
    expect(rooms.get(idle.code)).toBe(idle)
    expect(rooms.create(now)).not.toBeNull()
    expect(rooms.findByWatchKey(idle.watchKey)).toBeUndefined()
    expect(rooms.get(activeRoom.code)).toBe(activeRoom)
    expect(rooms.create(now)).toBeNull()
  })

  it('should reclaim a room with only recent agent presence when the host is full', async () => {
    let now = started
    const {host, room, rooms} = createRoom(() => now)
    const playingHost = rooms.create(now)
    const playing = playingHost && rooms.get(playingHost.code)
    const guest = playing?.seats.join('opponent')
    if (!playingHost || !playing || !guest) {
      throw new Error('Expected another room with two players')
    }
    const watcher = {close: vi.fn(), send: vi.fn()}
    room.watchers.add(watcher)

    now += waitingLifetime + 1
    const workerEntry = new URL('../../tactics/server-thread.ts', import.meta.url)
    const placeOrder = createOrderPlacement(rooms, workerEntry)
    const order = {caller: 'local-test', revision: 0, source: ''} as const
    expect((await placeOrder(playing, playingHost, order)).status).toBe(200)
    expect((await placeOrder(playing, guest, order)).status).toBe(200)
    expect(playing.revision).toBe(1)

    room.lastActiveAt = now
    room.agents.set(host.token, now + 90_000)
    const fresh = Array.from({length: 254}, () => rooms.create(now))
    expect(fresh).not.toContain(null)
    expect(rooms.get(host.code)).toBe(room)

    const waiting = room.changes.waitAfter(0, new AbortController().signal)
    expect(rooms.create(now)).not.toBeNull()
    expect(rooms.get(host.code)).toBeUndefined()
    expect(watcher.close).toHaveBeenCalledOnce()
    expect(await waiting).toBe(1)
    expect(rooms.get(playingHost.code)).toBe(playing)
    expect(rooms.create(now)).toBeNull()
  })

  it('should reject creation at capacity and admit a room after pruning', () => {
    const rooms = new Rooms()
    const maxRooms = 256
    const created = Array.from({length: maxRooms}, () => rooms.create(started))
    expect(new Set(created.map((host) => host?.code)).size).toBe(maxRooms)
    expect(created).not.toContain(null)
    expect(rooms.create(started + 5 * 60 * 1000)).toBeNull()
    expect(rooms.create(expires + 1)).not.toBeNull()
  })
})

describe('room admission', () => {
  it('should limit unfinished allocations by caller and reclaim them after five idle minutes', () => {
    const rooms = new Rooms()
    const caller = '192.0.2.1'
    const idleExpiry = started + 5 * 60 * 1000 + 1
    const allocated = Array.from({length: 8}, () => rooms.create(started, caller))
    expect(allocated).not.toContain(null)
    expect(rooms.atCallerLimit(caller, started)).toBe(true)
    expect(rooms.atCallerLimit('192.0.2.2', started)).toBe(false)
    expect(rooms.atCallerLimit(caller, idleExpiry)).toBe(false)
  })
  it('should count joined allocations across creation windows and release expired capacity', () => {
    const rooms = new Rooms()
    const caller = '192.0.2.1'
    const firstWindow = Array.from({length: 12}, () => rooms.create(started, caller))
    for (const host of firstWindow) {
      if (host) {
        rooms.get(host.code)?.seats.join('opponent')
      }
    }
    const second = started + 60_000
    expect(rooms.atCallerLimit(caller, second)).toBe(false)
    const secondWindow = Array.from({length: 12}, () => rooms.create(second, caller))
    for (const host of secondWindow) {
      if (host) {
        rooms.get(host.code)?.seats.join('opponent')
      }
    }
    expect(rooms.atCallerLimit(caller, second + 60_000)).toBe(true)
    expect(rooms.atCallerLimit('192.0.2.2', second + 60_000)).toBe(false)
    expect(rooms.atCallerLimit(caller, started + 5 * 60 * 1000 + 1)).toBe(false)
  })
})

it('should expire an idle room on the short lifetime if the guest never connects', () => {
  const {room, rooms} = createRoom()
  expect(room.seats.join('opponent')).not.toBeNull()

  const boundary = started + 5 * 60 * 1000
  expect(rooms.create(boundary)).not.toBeNull()
  expect(rooms.get(room.code)).toBe(room)
  expect(rooms.create(boundary + 1)).not.toBeNull()
  expect(rooms.get(room.code) === undefined).toBe(true)
})
