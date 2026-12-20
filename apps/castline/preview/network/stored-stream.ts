/* eslint-disable no-magic-numbers -- HTTP statuses for opening the event stream. */
import {randomUUID} from 'node:crypto'
import {type ServerResponse} from 'node:http'
import {type RoomTicket} from './protocol'
import {openRoomStream} from './room-sse'
import {type RoomStore} from './room-store'
import {connectedSeats, streamPayload} from './room-stream'
import {type RoomStreamLimits} from './room-stream-limits'
import {json} from './transport'
import {type Room, type RoomStream} from './types'

const STREAM_DURATION_MS = 45_000
const LEASE_GRACE_MS = 15_000
const RETRY_MS = 3_000
const RENEWAL_RETRY_MS = 250
const MAX_WATCH_STREAMS = 16
const MAX_PLAYER_STREAMS = 16
const MAX_TOKEN_STREAMS = 2

function openLease(room: Room, token: string | null, previous: string | undefined): string | null {
  const now = room.readTime()
  for (const [id, lease] of room.leases) {
    if (lease.expires <= now) {
      room.leases.delete(id)
    }
  }

  const candidate = previous === undefined ? undefined : room.leases.get(previous)
  const resumed = candidate?.renewable && candidate.token === token
  if (!resumed) {
    const leases = [...room.leases.values()]
    const spectators = leases.filter((lease) => lease.token === null).length
    const full =
      token === null
        ? spectators >= MAX_WATCH_STREAMS
        : leases.length - spectators >= MAX_PLAYER_STREAMS ||
          leases.filter((lease) => lease.token === token).length >= MAX_TOKEN_STREAMS
    if (full) {
      return null
    }
  }

  const id = resumed && previous !== undefined ? previous : randomUUID()
  room.leases.set(id, {expires: now + STREAM_DURATION_MS + LEASE_GRACE_MS, token})
  if (token !== null) {
    room.lastActiveAt = now
  }
  return id
}

function finishLease(room: Room | undefined, id: string, renewing: boolean): boolean {
  const lease = room?.leases.get(id)
  if (!room || !lease) {
    return false
  }
  const now = room.readTime()
  if (renewing) {
    room.leases.set(id, {...lease, expires: now + LEASE_GRACE_MS, renewable: true})
  } else {
    room.leases.delete(id)
  }
  if (lease.token !== null) {
    room.lastActiveAt = now
  }
  return renewing
}

interface StreamConnection {
  readonly limits: RoomStreamLimits
  readonly response: ServerResponse
  readonly seat?: RoomTicket
}

export async function openStoredStream(
  store: RoomStore,
  room: Room,
  {limits, response, seat}: StreamConnection,
): Promise<void> {
  const release = limits.reserve(response)
  if (!release) {
    json(response, 429, {message: '대결방 연결 한도에 도달했습니다.'})
    return
  }
  try {
    await streamRoom(store, room.code, response, seat)
  } finally {
    release()
  }
}

async function streamRoom(
  store: RoomStore,
  code: string,
  response: ServerResponse,
  seat?: RoomTicket,
): Promise<void> {
  const token = seat?.token ?? null
  const header = response.req.headers['last-event-id']
  const previous = typeof header === 'string' ? header : undefined
  const closed = new AbortController()
  const deadline = AbortSignal.timeout(STREAM_DURATION_MS)
  const signal = AbortSignal.any([closed.signal, deadline])
  const onClose = () => closed.abort()
  response.once('close', onClose)
  let id: string | undefined
  let stream: RoomStream | undefined
  let observed = false

  try {
    const admission = await store.access({code}, 'write', (current) => {
      if (!current || (token !== null && !current.seats.authorize(token))) {
        return 404
      }
      return openLease(current, token, previous) ?? 429
    })
    if (typeof admission !== 'string') {
      json(response, admission, {message: '대결방에 연결할 수 없습니다.'})
      return
    }

    id = admission
    if (response.destroyed || signal.aborted) {
      return
    }

    stream = openRoomStream(response)
    stream.send(`id: ${id}\nretry: ${RETRY_MS}\n\n`)
    let lastPayload: string | undefined
    await store.observe(code, signal, (current) => {
      const currentSeat = current?.seats.authorize(token)
      observed = current !== undefined && (token === null || Boolean(currentSeat))
      if (!current || !observed) {
        return false
      }
      const payload = streamPayload(
        current,
        currentSeat ?? undefined,
        connectedSeats(current, current.readTime()),
      )
      if (lastPayload !== payload) {
        stream?.send(payload)
        lastPayload = payload
      }
      return true
    })
  } finally {
    response.off('close', onClose)
    if (id !== undefined) {
      const leaseId = id
      const renewing = observed && signal.reason === deadline.reason && deadline.aborted
      const renew = await store.access({code}, 'write', (current) =>
        finishLease(current, leaseId, renewing && !response.destroyed),
      )
      if (renew) {
        stream?.send(`event: renew\nretry: ${RENEWAL_RETRY_MS}\ndata: {}\n\n`)
      }
    }
    stream?.close()
  }
}
