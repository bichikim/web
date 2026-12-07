import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {dailyLimit, DEFAULT_DAILY_LIMIT} from '../../companion/usage-settings.js'
import {rateLimitHash} from './postgres-rate-limit.js'
import type {CompanionQuotaStore} from './types.js'

export const DAY_SECONDS = 86_400
export const dailyAccountKey = (id: string) => `chat:account:day:${id}`

const QUERY_TIMEOUT = 4000
const UNLIMITED_LIMIT = -1
const userScope = (id: string) => `user:${id}`
const usageRow = z.object({
  defaultLimit: dailyLimit,
  override: z.union([dailyLimit, z.literal(UNLIMITED_LIMIT)]).nullable(),
  used: z.number().int().nonnegative(),
})
const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT)])},
})

export const createPostgresQuotaStore = (url: string): CompanionQuotaStore => {
  const sql = neon(url)
  const save = (scope: string, limit: number, signal: AbortSignal) =>
    sql.query(
      `INSERT INTO companion_daily_limits (scope, daily_limit) VALUES ($1, $2)
      ON CONFLICT (scope) DO UPDATE SET daily_limit = EXCLUDED.daily_limit`,
      [scope, limit],
      queryOptions(signal),
    )
  return {
    async read(userId, signal) {
      const [row] = await sql.query(
        `SELECT COALESCE(
            (SELECT daily_limit FROM companion_daily_limits WHERE scope = 'default'), $1
          ) AS "defaultLimit",
          (SELECT daily_limit FROM companion_daily_limits WHERE scope = $2) AS override,
          COALESCE((SELECT count FROM companion_rate_limits WHERE key_hash = $3 AND expires_at > now()), 0) AS used`,
        [
          DEFAULT_DAILY_LIMIT,
          userId === null ? null : userScope(userId),
          userId === null ? null : rateLimitHash(dailyAccountKey(userId)),
        ],
        queryOptions(signal),
      )
      const {defaultLimit, override, used} = usageRow.parse(row)
      return {defaultLimit, override: override === UNLIMITED_LIMIT ? 'unlimited' : override, used}
    },
    async reserve(userId, signal) {
      const rows = await sql.query(
        `WITH allowance AS (
          SELECT COALESCE(
            (SELECT daily_limit FROM companion_daily_limits WHERE scope = $1),
            (SELECT daily_limit FROM companion_daily_limits WHERE scope = 'default'),
            $2::integer
          ) AS daily_limit
        )
        INSERT INTO companion_rate_limits (key_hash, count, expires_at)
        SELECT $3, 1, now() + make_interval(secs => $4::integer) FROM allowance WHERE daily_limit <> 0
        ON CONFLICT (key_hash) DO UPDATE
        SET count = CASE WHEN companion_rate_limits.expires_at <= now() THEN 1 ELSE companion_rate_limits.count + 1 END,
          expires_at = CASE WHEN companion_rate_limits.expires_at <= now()
            THEN EXCLUDED.expires_at ELSE companion_rate_limits.expires_at END
        WHERE (SELECT daily_limit FROM allowance) < 0
          OR companion_rate_limits.expires_at <= now()
          OR companion_rate_limits.count < (SELECT daily_limit FROM allowance)
        RETURNING count`,
        [
          userScope(userId),
          DEFAULT_DAILY_LIMIT,
          rateLimitHash(dailyAccountKey(userId)),
          DAY_SECONDS,
        ],
        queryOptions(signal),
      )
      return rows.length > 0
    },
    async saveDefault(limit, signal) {
      await save('default', limit, signal)
    },
    async saveUser(id, limit, signal) {
      if (limit === null) {
        await sql.query(
          'DELETE FROM companion_daily_limits WHERE scope = $1',
          [userScope(id)],
          queryOptions(signal),
        )
      } else {
        await save(userScope(id), limit === 'unlimited' ? UNLIMITED_LIMIT : limit, signal)
      }
    },
  }
}
