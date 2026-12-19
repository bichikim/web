import {randomUUID} from 'node:crypto'
import {type Sql} from 'postgres'
import {type WaitLeaseRequest} from './room-store'
import {MAX_CALLER_WAITS, MAX_TOTAL_WAITS} from './room-waits'

const WAIT_LEASE_MS = 30_000

export async function reserveStoredWait(
  database: Sql,
  scope: string,
  {caller, code, side}: WaitLeaseRequest,
): Promise<(() => Promise<void>) | null> {
  const lease = randomUUID()
  const admitted = await database.begin(async (transaction) => {
    await transaction`SELECT pg_advisory_xact_lock(hashtext('castline.turn_waits'), hashtext(${scope}))`
    const now = Date.now()
    await transaction`DELETE FROM castline.turn_waits WHERE scope = ${scope} AND expires_at <= ${now}`
    const [capacity] = await transaction<{total: number; caller: number}[]>`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE caller = ${caller})::int AS caller
      FROM castline.turn_waits WHERE scope = ${scope}
    `
    if (capacity.total >= MAX_TOTAL_WAITS || capacity.caller >= MAX_CALLER_WAITS) {
      return false
    }
    const inserted = await transaction`
      INSERT INTO castline.turn_waits (scope, code, side, caller, lease_id, expires_at)
      SELECT scope, code, ${side}, ${caller}, ${lease}, ${now + WAIT_LEASE_MS}
      FROM castline.rooms WHERE scope = ${scope} AND code = ${code} AND expires_at > ${now}
      FOR KEY SHARE
      ON CONFLICT DO NOTHING RETURNING lease_id
    `
    return inserted.length > 0
  })

  return admitted
    ? async () => {
        await database`
          DELETE FROM castline.turn_waits
          WHERE scope = ${scope} AND code = ${code} AND side = ${side} AND lease_id = ${lease}
        `
      }
    : null
}
