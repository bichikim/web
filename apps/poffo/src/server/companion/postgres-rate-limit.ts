import {createHash} from 'node:crypto'
import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import type {CompanionRateLimitCheck} from './types.js'

const QUERY_TIMEOUT = 4000
const DEFAULT_WINDOW_SECONDS = 60
const counter = z.object({
  count: z.number().int().positive(),
  retryAfterSeconds: z.number().int().nonnegative(),
})

export const rateLimitHash = (key: string): string => createHash('sha256').update(key).digest('hex')

export const createPostgresRateLimit = (url: string | undefined): CompanionRateLimitCheck => {
  const sql = url ? neon(url) : undefined

  return async (key, limit, windowSeconds = DEFAULT_WINDOW_SECONDS, weight = 1) => {
    if (sql === undefined) {
      throw new Error('Companion rate limit is not configured')
    }
    if (weight > limit) {
      return {allowed: false, retryAfterSeconds: windowSeconds}
    }
    const digest = rateLimitHash(key)
    const [rows] = await sql.transaction(
      [
        sql.query(
          `INSERT INTO companion_rate_limits (key_hash, count, expires_at)
          VALUES ($1, $4::integer, now() + make_interval(secs => $3::integer))
          ON CONFLICT (key_hash) DO UPDATE
          SET count = CASE
            WHEN companion_rate_limits.expires_at <= now() THEN EXCLUDED.count
            ELSE companion_rate_limits.count + EXCLUDED.count
          END,
          expires_at = CASE
            WHEN companion_rate_limits.expires_at <= now() THEN EXCLUDED.expires_at
            ELSE companion_rate_limits.expires_at
          END
          WHERE companion_rate_limits.expires_at <= now()
            OR companion_rate_limits.count + EXCLUDED.count <= $2::integer
          RETURNING count,
            greatest(0, ceil(extract(epoch FROM expires_at - now())))::integer AS "retryAfterSeconds"`,
          [digest, limit, windowSeconds, weight],
        ),
        sql.query(
          `DELETE FROM companion_rate_limits
          WHERE key_hash IN (
            SELECT key_hash FROM companion_rate_limits
            WHERE expires_at <= now()
            ORDER BY expires_at
            LIMIT 32
            FOR UPDATE SKIP LOCKED
          )`,
        ),
      ],
      {fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT)}},
    )
    if (rows?.length === 0) {
      const [active] = await sql.query(
        `SELECT greatest(0, ceil(extract(epoch FROM expires_at - now())))::integer AS "retryAfterSeconds"
         FROM companion_rate_limits WHERE key_hash = $1`,
        [digest],
        {fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT)}},
      )
      return {allowed: false, retryAfterSeconds: active?.retryAfterSeconds ?? 0}
    }
    const {count, retryAfterSeconds} = counter.parse(rows?.[0])
    return {allowed: count <= limit, retryAfterSeconds}
  }
}
