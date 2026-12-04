import {type Server} from 'node:net'
import {callerNetwork} from './transport'

const MAX_HOST_CONNECTIONS = 160
const MAX_CALLER_CONNECTIONS = 16

export const HOST_HTTP_OPTIONS = {
  connectionsCheckingInterval: 1_000,
  headersTimeout: 10_000,
  keepAliveTimeout: 5_000,
  requestTimeout: 15_000,
}

export const TLS_HANDSHAKE_TIMEOUT = 10_000

export function limitHostSockets(server: Server): void {
  const callers = new Map<string, number>()
  server.maxConnections = MAX_HOST_CONNECTIONS
  server.prependListener('connection', (socket) => {
    const caller = callerNetwork(socket.remoteAddress)
    const occupied = callers.get(caller) ?? 0
    if (occupied >= MAX_CALLER_CONNECTIONS) {
      socket.destroy()
      return
    }
    callers.set(caller, occupied + 1)
    socket.once('close', () => {
      const remaining = (callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        callers.delete(caller)
      } else {
        callers.set(caller, remaining)
      }
    })
  })
}
