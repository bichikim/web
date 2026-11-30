import {once} from 'node:events'
import {type ServerResponse} from 'node:http'
import {type RoomStream} from './types'

const HTTP_OK = 200
const DRAIN_DEADLINE_MS = 10_000

export function openRoomStream(response: ServerResponse): RoomStream {
  const closed = new AbortController()
  let blocked = false
  let pending: string | undefined
  response.once('close', () => closed.abort())

  function send(message: string): void {
    if (closed.signal.aborted || response.destroyed || response.writableEnded) {
      return
    }
    if (blocked) {
      pending = message
      return
    }
    if (response.write(message)) {
      return
    }

    blocked = true
    const signal = AbortSignal.any([closed.signal, AbortSignal.timeout(DRAIN_DEADLINE_MS)])
    once(response, 'drain', {signal})
      .then(() => {
        blocked = false
        const latest = pending
        pending = undefined
        if (latest !== undefined) {
          send(latest)
        }
      })
      .catch(() => {
        pending = undefined
        if (!closed.signal.aborted && !response.destroyed) {
          response.destroy()
        }
      })
  }

  response.writeHead(HTTP_OK, {
    'cache-control': 'no-store, no-transform',
    'content-type': 'text/event-stream; charset=utf-8',
    'x-accel-buffering': 'no',
  })
  response.flushHeaders()
  return {
    close: () => {
      pending = undefined
      response.end()
    },
    send,
  }
}
