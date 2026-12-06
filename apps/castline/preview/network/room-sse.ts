import {once} from 'node:events'
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {allowsRoomOrigin, json, sameOriginFrameHeaders} from './transport'
import {type RoomStream} from './types'

const HTTP_OK = 200
const HTTP_FORBIDDEN = 403
const DRAIN_DEADLINE_MS = 10_000

export function rejectCrossOriginStream(
  {headers, socket}: IncomingMessage,
  response: ServerResponse,
): boolean {
  const site = headers['sec-fetch-site']
  if (
    (site === undefined || site === 'none' || site === 'same-origin') &&
    allowsRoomOrigin(headers, socket)
  ) {
    return false
  }
  json(response, HTTP_FORBIDDEN, {message: 'Castline 페이지에서 연결하세요.'})
  return true
}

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
    ...sameOriginFrameHeaders,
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
