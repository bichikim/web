import {EventEmitter, on} from 'node:events'
import {type Sql} from 'postgres'
import {reclaimStoredRoom} from './postgres-room-capacity'
import {reserveStoredWait} from './postgres-room-waits'
import {type RoomLookup, type RoomStore} from './room-store'
import {connectedSeats} from './room-stream'
import {
  makeCode,
  MAX_ROOMS,
  MAX_ROOMS_PER_CALLER,
  MAX_WAITING_PER_CALLER,
  newRoom,
  roomExpiry,
} from './rooms'
import {restoreRoom, type SavedRoom, saveRoom} from './saved-room'

const CODE_ATTEMPTS = 4

interface RoomRow {
  readonly state: SavedRoom
}

export function createPostgresRooms(
  database: Sql,
  scope: string,
  openListener: () => Sql,
): RoomStore {
  const channel = (code: string): string => `castline_${scope}_${code}`

  let listeners: {sql: Sql; active: number} | undefined

  function acquireListener() {
    const session = (listeners ??= {active: 0, sql: openListener()})
    session.active += 1
    return {
      release: async () => {
        session.active -= 1
        if (session.active === 0) {
          listeners = undefined
          await session.sql.end({timeout: 1})
        }
      },
      sql: session.sql,
    }
  }

  async function read(lookup: RoomLookup) {
    const key =
      'code' in lookup ? database`code = ${lookup.code}` : database`watch_key = ${lookup.watchKey}`
    const [found] = await database<RoomRow[]>`
      SELECT state FROM castline.rooms
      WHERE scope = ${scope} AND ${key} AND expires_at > ${Date.now()}
    `
    return found ? restoreRoom(found.state) : undefined
  }

  return {
    access: async (lookup, mode, operation) => {
      if (mode === 'read') {
        return operation(await read(lookup))
      }
      const {result} = await database.begin(async (transaction) => {
        const key =
          'code' in lookup
            ? transaction`code = ${lookup.code}`
            : transaction`watch_key = ${lookup.watchKey}`
        const [found] = await transaction<RoomRow[]>`
          SELECT state FROM castline.rooms
          WHERE scope = ${scope} AND ${key} AND expires_at > ${Date.now()} FOR UPDATE
        `
        if (found === undefined) {
          return {result: await operation(undefined)}
        }
        const room = restoreRoom(found.state)
        const before = JSON.stringify(saveRoom(room))
        const previousCursor = room.changes.cursor
        const beforePresence = connectedSeats(room, room.readTime())
        const result = await operation(room)
        const afterPresence = connectedSeats(room, room.readTime())
        if (
          previousCursor === room.changes.cursor &&
          (beforePresence.wizard !== afterPresence.wizard ||
            beforePresence.opponent !== afterPresence.opponent)
        ) {
          room.changes.publish()
        }
        const after = JSON.stringify(saveRoom(room))
        if (before !== after) {
          await transaction`
            UPDATE castline.rooms SET state = ${after}::text::jsonb, expires_at = ${roomExpiry(room)},
              waiting = ${!room.seats.claimed('opponent')}
            WHERE scope = ${scope} AND code = ${room.code}
          `
          if (room.changes.cursor !== previousCursor) {
            await transaction`SELECT pg_notify(${channel(room.code)}, '')`
          }
        }
        return {result}
      })
      return result
    },
    create: (caller) =>
      database.begin(async (transaction) => {
        await transaction`SELECT pg_advisory_xact_lock(hashtext('castline.rooms'), hashtext(${scope}))`
        const now = Date.now()
        await transaction`DELETE FROM castline.rooms WHERE scope = ${scope} AND expires_at <= ${now}`
        const [capacity] = await transaction<{total: number; retained: number; waiting: number}[]>`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE creator = ${caller})::int AS retained,
               count(*) FILTER (WHERE creator = ${caller} AND waiting)::int AS waiting
        FROM castline.rooms WHERE scope = ${scope}
      `
        if (
          capacity.retained >= MAX_ROOMS_PER_CALLER ||
          capacity.waiting >= MAX_WAITING_PER_CALLER
        ) {
          return 'caller-limit'
        }
        if (capacity.total >= MAX_ROOMS) {
          const reclaimed = await reclaimStoredRoom(transaction, scope, now)
          if (reclaimed === undefined) {
            return 'capacity'
          }
          await transaction`SELECT pg_notify(${channel(reclaimed)}, '')`
        }
        for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
          const room = newRoom(makeCode(), now, caller)
          const ticket = room.seats.handoff('wizard')
          // eslint-disable-next-line no-await-in-loop -- A collision retries with a fresh code.
          const inserted = await transaction`
          INSERT INTO castline.rooms (scope, code, watch_key, creator, expires_at, waiting, state)
          VALUES (${scope}, ${room.code}, ${room.watchKey}, ${caller}, ${roomExpiry(room)}, true,
                  ${JSON.stringify(saveRoom(room))}::text::jsonb)
          ON CONFLICT DO NOTHING RETURNING code
        `
          if (inserted.length > 0) {
            return ticket
          }
        }
        return 'capacity'
      }),
    observe: async (code, signal, receive) => {
      if (signal.aborted) {
        return
      }
      const updates = new EventEmitter()
      const changed = () => updates.emit('change')
      const changes = on(updates, 'change', {signal})
      const listener = acquireListener()
      let connection: Awaited<ReturnType<typeof database.listen>> | undefined
      try {
        connection = await listener.sql.listen(channel(code), changed, changed)
        if (signal.aborted || !(await read({code}).then(receive))) {
          return
        }
        for await (const _change of changes) {
          // eslint-disable-next-line no-await-in-loop -- Process committed room versions in order.
          if (!(await read({code}).then(receive))) {
            return
          }
        }
      } catch (error) {
        if (!signal.aborted) {
          throw error
        }
      } finally {
        try {
          await changes.return?.()
          await connection?.unlisten()
        } finally {
          await listener.release()
        }
      }
    },
    reserveWait: (request) => reserveStoredWait(database, scope, request),
  }
}
