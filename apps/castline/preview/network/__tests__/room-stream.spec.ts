import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {connect, watch} from '../room-stream'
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
})
