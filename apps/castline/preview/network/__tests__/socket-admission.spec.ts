// @vitest-environment node
import {once} from 'node:events'
import {Server, Socket} from 'node:net'
import {describe, expect, it} from 'vitest'
import {limitHostSockets} from '../socket-admission'

function connection(server: Server, caller: string): Socket {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', {value: caller})
  server.emit('connection', socket)
  return socket
}

describe('limitHostSockets', () => {
  it('should reject a peer before downstream admission and restore its slot after close', async () => {
    const server = new Server()
    const states: boolean[] = []
    server.on('connection', (socket) => states.push(socket.destroyed))
    limitHostSockets(server)
    expect(server.maxConnections).toBe(160)

    const accepted = Array.from({length: 16}, () => connection(server, 'first'))
    expect(accepted.every((socket) => !socket.destroyed)).toBe(true)
    expect(connection(server, 'first').destroyed).toBe(true)
    expect(states.at(-1)).toBe(true)
    expect(connection(server, 'second').destroyed).toBe(false)

    const released = once(accepted[0], 'close')
    accepted[0].destroy()
    await released
    expect(connection(server, 'first').destroyed).toBe(false)
    expect(connection(server, 'first').destroyed).toBe(true)
  })
})
