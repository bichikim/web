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
    expect(rooms.create(expires)).toBeNull()
    expect(rooms.create(expires + 1)).not.toBeNull()
  })
})
