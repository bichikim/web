// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {RoomStreamLimits} from '../room-stream-limits'

function response(caller: string): ServerResponse {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', {value: caller})
  return new ServerResponse(new IncomingMessage(socket))
}

describe('RoomStreamLimits', () => {
  it('should apply one caller quota across openings and admit another peer or a closed slot', () => {
    const limits = new RoomStreamLimits()
    const held = Array.from({length: 8}, () => response('first'))
    for (const connection of held) {
      expect(limits.open(connection, () => true)).toBe(true)
    }

    const connect = vi.fn(() => true)
    const extra = response('first')
    expect(limits.open(extra, connect)).toBe(false)
    expect(connect).not.toHaveBeenCalled()
    expect(extra.headersSent).toBe(false)
    expect(limits.open(response('second'), connect)).toBe(true)
    held[0].emit('close')
    expect(limits.open(extra, connect)).toBe(true)
  })

  it('should bound total openings without using capacity from another stream type', () => {
    const spectators = new RoomStreamLimits()
    const players = new RoomStreamLimits()
    const held = Array.from({length: 64}, (_, index) => response(`peer-${index}`))
    for (const connection of held) {
      expect(spectators.open(connection, () => true)).toBe(true)
    }
    const open = vi.fn(() => true)
    expect(spectators.open(response('another'), open)).toBe(false)
    expect(open).not.toHaveBeenCalled()
    expect(players.open(response('another'), open)).toBe(true)
    held[0].emit('close')
    expect(spectators.open(response('another'), open)).toBe(true)
  })

  it('should release rejected local admission and skip a response that already closed', () => {
    const limits = new RoomStreamLimits()
    const rejected = response('first')
    expect(limits.open(rejected, () => false)).toBe(false)
    expect(rejected.listenerCount('close')).toBe(0)

    const closed = response('first')
    closed.destroy()
    const connect = vi.fn(() => true)
    expect(limits.open(closed, connect)).toBe(false)
    expect(connect).not.toHaveBeenCalled()

    for (const connection of Array.from({length: 8}, () => response('first'))) {
      expect(limits.open(connection, connect)).toBe(true)
    }
  })
})
