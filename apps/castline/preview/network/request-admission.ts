import {type RequestListener} from 'node:http'
import {type Socket} from 'node:net'

const MAX_PENDING_REQUESTS = 2
const MAX_REQUESTS_PER_SOCKET = 32

interface RequestCount {
  pending: number
  received: number
}

export function limitHostRequests(handle: RequestListener): RequestListener {
  const requests = new WeakMap<Socket, RequestCount>()

  return (request, response) => {
    const {socket} = request
    if (socket.destroyed) {
      return
    }
    const counts = requests.get(socket) ?? {pending: 0, received: 0}
    if (
      counts.pending >= MAX_PENDING_REQUESTS ||
      counts.received >= MAX_REQUESTS_PER_SOCKET ||
      socket.writableNeedDrain
    ) {
      socket.destroy()
      return
    }
    counts.received += 1
    counts.pending += 1
    requests.set(socket, counts)
    if (counts.received === MAX_REQUESTS_PER_SOCKET) {
      response.setHeader('Connection', 'close')
    }
    let pending = true
    const release = () => {
      if (pending) {
        pending = false
        counts.pending -= 1
        response.off('finish', release)
        response.off('close', release)
      }
    }
    response.once('finish', release)
    response.once('close', release)
    handle(request, response)
  }
}
