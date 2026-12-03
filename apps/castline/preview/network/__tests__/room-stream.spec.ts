import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {type RoomTicket} from '../protocol'
import {broadcastControl, connect, seatConnected, watch} from '../room-stream'
import {Rooms} from '../rooms'

describe('room stream admission', () => {
  it('should enforce separate room limits before sending headers or broadcasting', () => {
    const rooms = new Rooms()
    const host = rooms.create(Date.now())
    const room = host === null ? undefined : rooms.get(host.code)
    if (host === null || room === undefined) {
      throw new Error('Expected the first room')
    }
    for (const position of ['wizard', 'opponent'] as const) {
      for (let index = 0; index < 8; index += 1) {
        room.peers[position].set({close: vi.fn(), send: vi.fn()}, String(index))
      }
    }
    for (let index = 0; index < 16; index += 1) {
      room.watchers.add({close: vi.fn(), send: vi.fn()})
    }
    const response = new ServerResponse(new IncomingMessage(new Socket()))

    expect(connect(response, room, host)).toBe(false)
    expect(watch(response, room)).toBe(false)
    expect(response.headersSent).toBe(false)
    expect(room.changes.cursor).toBe(0)
  })

  it('should send control updates only to changed sessions unless public presence changes', () => {
    const rooms = new Rooms()
    const now = Date.now()
    const host = rooms.create(now)
    const room = host === null ? undefined : rooms.get(host.code)
    if (host === null || room === undefined) {
      throw new Error('Expected the first room')
    }
    const recover = () => {
      const claim = room.seats.claim(room.seats.recoveryKey(host), now)
      if (claim.kind !== 'recovered') {
        throw new Error('Expected a recovered seat')
      }
      return claim.seat
    }
    const attach = (seat: RoomTicket) => {
      const peer = {close: vi.fn(), send: vi.fn()}
      room.peers[seat.side].set(peer, seat.token)
      return peer.send
    }
    const viewer = recover()
    const inactive = recover()
    const other = room.seats.handoff('opponent')
    const hostUpdates = attach(host)
    const viewerUpdates = attach(viewer)
    const duplicateUpdates = attach(viewer)
    const otherUpdates = attach(other)
    const spectator = {close: vi.fn(), send: vi.fn()}
    room.watchers.add(spectator)
    const wasConnected = seatConnected(room, 'wizard', now)

    room.seats.takeControl(viewer)
    broadcastControl(room, viewer, {now, previous: host.token, wasConnected})

    expect(hostUpdates).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('"canControl":false'),
    )
    expect(viewerUpdates).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('"canControl":true'),
    )
    expect(duplicateUpdates).toHaveBeenCalledExactlyOnceWith(viewerUpdates.mock.calls[0][0])
    expect(otherUpdates).not.toHaveBeenCalled()
    expect(spectator.send).not.toHaveBeenCalled()
    expect(room.changes.cursor).toBe(1)

    room.seats.takeControl(inactive)
    broadcastControl(room, inactive, {now, previous: viewer.token, wasConnected})

    expect(otherUpdates).toHaveBeenCalledTimes(1)
    expect(spectator.send).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('"connected":{"opponent":true,"wizard":false}'),
    )
    expect(room.changes.cursor).toBe(2)
  })
})
