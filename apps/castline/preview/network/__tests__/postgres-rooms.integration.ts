/* eslint-disable no-magic-numbers -- Test fixtures and observable timeout bounds. */
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:http'
import postgres from 'postgres'
import {describe, expect, it, onTestFinished} from 'vitest'
import {createPostgresRooms} from '../postgres-rooms'
import {type RoomStore} from '../room-store'
import {MAX_ROOMS, newRoom, roomExpiry} from '../rooms'
import {saveRoom} from '../saved-room'
import {createRoomHandler} from '../server'

const connection = process.env.CASTLINE_DATABASE_URL

function startDatabase() {
  const scope = `test_${randomUUID().replaceAll('-', '')}`
  const connect = () => postgres(connection ?? '', {connection: {application_name: scope}})
  const database = connect()
  onTestFinished(async () => {
    await database`DELETE FROM castline.rooms WHERE scope = ${scope}`
    await database.end({timeout: 2})
  })
  return {connect, database, scope, store: createPostgresRooms(database, scope, connect)}
}

async function startMcp(store: RoomStore) {
  const handle = createRoomHandler(
    new URL('../../tactics/server-thread.ts', import.meta.url),
    undefined,
    {store},
  )
  const server = createServer((request, response) => void handle(request, response))
  server.listen(0, '127.0.0.1')
  onTestFinished(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected an HTTP listener.')
  }

  return async (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/mcp`, {
      body: JSON.stringify({
        id: 1,
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {arguments: args, name},
      }),
      headers: {accept: 'application/json, text/event-stream', 'content-type': 'application/json'},
      method: 'POST',
      signal,
    })
    expect(response.status).toBe(200)
    return (await response.json()).result
  }
}

function withObservationSignal(store: RoomStore, started: () => void): RoomStore {
  return {
    ...store,
    observe: (code, signal, receive) =>
      store.observe(code, signal, (room) => {
        started()
        return receive(room)
      }),
  }
}

describe.skipIf(!connection)('shared Postgres duel rooms', () => {
  it('admits only one MCP wait for the same seat across server instances', async () => {
    const {connect, database, scope, store} = startDatabase()
    const active = Promise.withResolvers<void>()
    const first = await startMcp(withObservationSignal(store, active.resolve))
    const second = await startMcp(createPostgresRooms(database, scope, connect))
    const ticket = await store.create('duelist')
    if (typeof ticket === 'string') {
      throw new Error('Expected a seat.')
    }

    const credentials = {roomCode: ticket.code, seatToken: ticket.token}
    const {structuredContent: initial} = await first('get_state', credentials)
    const request = {...credentials, afterCursor: initial.cursor, waitMs: 1_000}
    const pending = first('wait_for_turn', request)
    await Promise.race([
      active.promise,
      pending.then(() => {
        throw new Error('The first request completed before it started observing.')
      }),
    ])
    const duplicate = await second('wait_for_turn', request)
    await pending
    expect(duplicate.isError).toBe(true)
    expect(duplicate.content[0]?.text).toContain('진행 중인 대기가 끝난 뒤 다시 시도하세요')
    const next = await second('wait_for_turn', {...request, waitMs: 20})
    expect(next.isError).toBeFalsy()
  })

  it('closes the dedicated listening connection after all observations end', async () => {
    const {database, scope, store} = startDatabase()
    const ticket = await store.create('duelist')
    if (typeof ticket === 'string') {
      throw new Error('Expected a room.')
    }
    const controller = new AbortController()
    const observations = Array.from({length: 4}, () => {
      const ready = Promise.withResolvers<void>()
      const running = store.observe(ticket.code, controller.signal, () => {
        ready.resolve()
        return true
      })
      return {ready: ready.promise, running}
    })
    async function sessions() {
      const [row] = await database<{count: number}[]>`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE application_name = ${scope} AND pid <> pg_backend_pid()
          AND lower(query) ~ '^(listen|unlisten) '
      `
      return row.count
    }
    try {
      await Promise.all(observations.map(({ready}) => ready))
      expect(await sessions()).toBe(1)
    } finally {
      controller.abort()
      await Promise.all(observations.map(({running}) => running))
    }
    await expect.poll(sessions, {timeout: 500}).toBe(0)
  })

  it('reclaims a stale played room at the capacity limit and protects connected rooms', async () => {
    const {database, scope, store} = startDatabase()
    const now = Date.now()
    const old = now - 360_000
    const rows = Array.from({length: MAX_ROOMS}, (_, index) => {
      const room = newRoom(`T${String(index).padStart(5, '0')}`, old, 'other')
      const seat = room.seats.handoff('wizard')
      if (index > 0) {
        room.leases.set('browser', {expires: now + 60_000, token: seat.token})
      }
      room.history.push({packet: {after: room.duel, before: room.duel, events: []}, scripts: {}})
      return {
        code: room.code,
        creator: room.creator,
        expires_at: roomExpiry(room),
        scope,
        state: database.json(JSON.parse(JSON.stringify(saveRoom(room)))),
        waiting: true,
        watch_key: room.watchKey,
      }
    })
    await database`INSERT INTO castline.rooms ${database(rows)}`
    const created = await store.create('new-duelist')
    expect(created).not.toBe('capacity')
    expect(typeof created).toBe('object')
    expect(await store.access({code: rows[0].code}, 'read', (room) => room?.code)).toBeUndefined()
    expect(await store.access({code: rows[1].code}, 'read', (room) => room?.code)).toBe(
      rows[1].code,
    )
    const [remaining] = await database<
      {count: number}[]
    >`SELECT count(*)::int AS count FROM castline.rooms WHERE scope = ${scope}`
    expect(remaining.count).toBe(MAX_ROOMS)
  })
})
