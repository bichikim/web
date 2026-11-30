import {describe, expect, it, vi} from 'vitest'
import {Rooms} from '../rooms'

const started = Date.UTC(2026, 0, 1)
const lifetime = 12 * 60 * 60 * 1000
const expires = started + lifetime

function createRoom() {
  const rooms = new Rooms()
  const host = rooms.create(started)
  const room = host === null ? undefined : rooms.get(host.code)
  if (!host || !room) {
    throw new Error('The first room should be available.')
  }
  return {host, room, rooms}
}

describe('Rooms', () => {
  it('should create a room with a controlling host and resolve its public watch key', () => {
    const {host, room, rooms} = createRoom()
    expect(host.side).toBe('wizard')
    expect(room.seats.canControl(host)).toBe(true)
    expect(rooms.findByWatchKey(room.watchKey)).toBe(room)
  })

  it('should prune an idle room only after the lifetime boundary', () => {
    const {room, rooms} = createRoom()
    room.seats.join('opponent')
    room.connectedSeats.add('wizard')
    room.connectedSeats.add('opponent')
    expect(rooms.create(expires)).not.toBeNull()
    expect(rooms.get(room.code)).toBe(room)

    expect(rooms.create(expires + 1)).not.toBeNull()
    expect(rooms.findByWatchKey(room.watchKey)).toBeUndefined()
  })

  it('should keep a connected room and prune it after the last player disconnects', () => {
    const {host, room, rooms} = createRoom()
    const stream = {close: vi.fn(), send: vi.fn()}
    room.peers.wizard.set(stream, host.token)
    rooms.create(expires + 1)
    expect(rooms.findByWatchKey(room.watchKey)).toBe(room)

    room.peers.wizard.delete(stream)
    rooms.create(expires + 2)
    expect(rooms.findByWatchKey(room.watchKey)).toBeUndefined()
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
