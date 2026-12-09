// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {limitHostRequests} from '../request-admission'

function requestPair(socket: Socket) {
  const request = new IncomingMessage(socket)
  return {request, response: new ServerResponse(request)}
}

describe('limitHostRequests', () => {
  it('should allow pipelining only within capacity and release a finished response once', () => {
    const handler = vi.fn()
    const admit = limitHostRequests(handler)
    const socket = new Socket()
    const first = requestPair(socket)
    const second = requestPair(socket)
    admit(first.request, first.response)
    admit(second.request, second.response)
    first.response.emit('finish')
    first.response.emit('close')
    const replacement = requestPair(socket)
    admit(replacement.request, replacement.response)
    expect(handler).toHaveBeenCalledTimes(3)
    expect(socket.destroyed).toBe(false)

    const excess = requestPair(socket)
    admit(excess.request, excess.response)
    expect(handler).toHaveBeenCalledTimes(3)
    expect(excess.response.headersSent).toBe(false)
    expect(socket.destroyed).toBe(true)
  })

  it('should skip response work on a socket waiting for drain', () => {
    const handler = vi.fn()
    const admit = limitHostRequests(handler)
    const socket = new Socket()
    Object.defineProperty(socket, 'writableNeedDrain', {value: true})
    const {request, response} = requestPair(socket)
    admit(request, response)

    expect(handler).not.toHaveBeenCalled()
    expect(response.headersSent).toBe(false)
    expect(socket.destroyed).toBe(true)
  })

  it('should close a reused connection at its lifetime request limit', () => {
    const handler = vi.fn()
    const admit = limitHostRequests(handler)
    const socket = new Socket()
    for (let index = 1; index <= 32; index += 1) {
      const {request, response} = requestPair(socket)
      admit(request, response)
      expect(response.getHeader('Connection')).toBe(index === 32 ? 'close' : undefined)
      response.emit('finish')
    }
    const extra = requestPair(socket)
    admit(extra.request, extra.response)
    expect(handler).toHaveBeenCalledTimes(32)
    expect(socket.destroyed).toBe(true)
  })
})
