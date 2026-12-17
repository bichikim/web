import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {
  billablePoSubunits,
  dailyLimit,
  DEFAULT_DAILY_LIMIT,
  SUBUNITS_PER_HUNDREDTH_PO,
  SUBUNITS_PER_PO,
  USAGE_PAGE_SIZE,
  usagePage,
} from '../../companion/usage-settings.js'
import {rateLimitHash} from './postgres-rate-limit.js'
import type {CompanionQuotaStore} from './types.js'

export const DAY_SECONDS = 86_400
export const dailyAccountKey = (id: string) => `chat:account:day:${id}`

const QUERY_TIMEOUT = 4000
const RESERVATION_SECONDS = 120
const UNLIMITED_LIMIT = -1
const USER_SCOPE_PREFIX = 'user:'
const userScope = (id: string) => `${USER_SCOPE_PREFIX}${id}`
const usageRow = z.object({
  defaultLimit: dailyLimit,
  override: z.union([dailyLimit, z.literal(UNLIMITED_LIMIT)]).nullable(),
  used: z.number().nonnegative(),
})
const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT)])},
})

const SETTLE_FOREGROUND = `UPDATE companion_daily_po_usage
SET spent = spent + $3::bigint, api_spent = api_spent + $4::bigint,
  reservation = NULL, lease_until = NULL
WHERE account_key = $1 AND reservation = $2::uuid`

// Consume the summary reservation in the same statement that updates the account's usage totals.
const SETTLE_SUMMARY = `WITH released AS (
  DELETE FROM companion_daily_po_usage
  WHERE account_key = $1 AND reservation = $2::uuid
  RETURNING account_key
)
INSERT INTO companion_daily_po_usage AS usage (account_key, spent, api_spent, expires_at)
SELECT $5, $3::bigint, $4::bigint, now() + make_interval(secs => $6::integer)
FROM released WHERE $3::bigint > 0 OR $4::bigint > 0
ON CONFLICT (account_key) DO UPDATE SET
  spent = EXCLUDED.spent + CASE WHEN usage.expires_at > now() THEN usage.spent ELSE 0 END,
  api_spent = EXCLUDED.api_spent + CASE WHEN usage.expires_at > now() THEN usage.api_spent ELSE 0 END,
  expires_at = CASE WHEN usage.expires_at > now() THEN usage.expires_at ELSE EXCLUDED.expires_at END`

export const createPostgresQuotaStore = (url: string): CompanionQuotaStore => {
  const sql = neon(url)
  const save = (scope: string, limit: number, signal: AbortSignal) =>
    sql.query(
      `INSERT INTO companion_daily_po_limits (scope, daily_limit) VALUES ($1, $2)
      ON CONFLICT (scope) DO UPDATE SET daily_limit = EXCLUDED.daily_limit`,
      [scope, limit],
      queryOptions(signal),
    )
  return {
    async list({offset, search}, signal) {
      const [row] = await sql.query(
        `WITH matching AS (
          SELECT id, lower(email) AS email
          FROM neon_auth."user"
          WHERE "emailVerified" AND ($1 = '' OR strpos(lower(email), $1) > 0)
        ), page AS (
          SELECT id, email
          FROM matching
          ORDER BY email, id
          LIMIT $2 OFFSET $3
        )
        SELECT
          COALESCE((SELECT daily_limit FROM companion_daily_po_limits WHERE scope = 'default'), $4) AS "defaultLimit",
          (SELECT count(*)::double precision FROM matching) AS total,
          COALESCE(jsonb_agg(jsonb_build_object(
            'email', page.email,
            'override', CASE
              WHEN limits.daily_limit = $7 THEN to_jsonb('unlimited'::text)
              ELSE to_jsonb(limits.daily_limit)
            END,
            'used', COALESCE(usage.spent::double precision / $8, 0)
          ) ORDER BY page.email, page.id), '[]'::jsonb) AS accounts
        FROM page
        LEFT JOIN companion_daily_po_limits limits ON limits.scope = $5 || page.id::text
        LEFT JOIN companion_daily_po_usage usage
          ON usage.account_key = encode(sha256(convert_to($6 || page.id::text, 'UTF8')), 'hex')
          AND usage.expires_at > now()`,
        [
          search,
          USAGE_PAGE_SIZE,
          offset,
          DEFAULT_DAILY_LIMIT,
          USER_SCOPE_PREFIX,
          dailyAccountKey(''),
          UNLIMITED_LIMIT,
          SUBUNITS_PER_PO,
        ],
        queryOptions(signal),
      )
      return usagePage.parse(row)
    },
    async read(userId, signal) {
      const [row] = await sql.query(
        `SELECT COALESCE(
            (SELECT daily_limit FROM companion_daily_po_limits WHERE scope = 'default'), $1
          ) AS "defaultLimit",
          (SELECT daily_limit FROM companion_daily_po_limits WHERE scope = $2) AS override,
          COALESCE((SELECT spent::double precision / $4 FROM companion_daily_po_usage
            WHERE account_key = $3 AND expires_at > now()), 0) AS used`,
        [
          DEFAULT_DAILY_LIMIT,
          userId === null ? null : userScope(userId),
          userId === null ? null : rateLimitHash(dailyAccountKey(userId)),
          SUBUNITS_PER_PO,
        ],
        queryOptions(signal),
      )
      const {defaultLimit, override, used} = usageRow.parse(row)
      return {defaultLimit, override: override === UNLIMITED_LIMIT ? 'unlimited' : override, used}
    },
    async reserve(userId, signal, mode) {
      const accountKey = rateLimitHash(dailyAccountKey(userId))
      const key = mode === 'summary' ? rateLimitHash(`chat:summary:usage:${userId}`) : accountKey
      const reservation = crypto.randomUUID()
      const rows = await sql.query(
        `WITH allowance AS (
          SELECT COALESCE(
            (SELECT daily_limit FROM companion_daily_po_limits WHERE scope = $1),
            (SELECT daily_limit FROM companion_daily_po_limits WHERE scope = 'default'),
            $2::integer
          ) AS daily_limit
        )
        INSERT INTO companion_daily_po_usage (account_key, expires_at, reservation, lease_until)
        SELECT $3, now() + make_interval(secs => $4::integer),
          $5::uuid, now() + make_interval(secs => $6::integer)
        FROM allowance WHERE daily_limit <> 0
          AND ($3 = $8 OR daily_limit < 0 OR NOT EXISTS (
            SELECT 1 FROM companion_daily_po_usage
            WHERE account_key = $8 AND expires_at > now() AND spent >= daily_limit * $7::bigint
          ))
        ON CONFLICT (account_key) DO UPDATE
        SET reservation = EXCLUDED.reservation, lease_until = EXCLUDED.lease_until,
          spent = CASE WHEN companion_daily_po_usage.expires_at <= now()
            THEN 0 ELSE companion_daily_po_usage.spent END,
          api_spent = CASE WHEN companion_daily_po_usage.expires_at <= now()
            THEN 0 ELSE companion_daily_po_usage.api_spent END,
          expires_at = CASE WHEN companion_daily_po_usage.expires_at <= now()
            THEN EXCLUDED.expires_at ELSE companion_daily_po_usage.expires_at END
        WHERE (companion_daily_po_usage.lease_until IS NULL OR companion_daily_po_usage.lease_until <= now())
          AND ((SELECT daily_limit FROM allowance) < 0
            OR companion_daily_po_usage.expires_at <= now()
            OR companion_daily_po_usage.spent < (SELECT daily_limit FROM allowance) * $7::bigint)
        RETURNING account_key`,
        [
          userScope(userId),
          DEFAULT_DAILY_LIMIT,
          key,
          DAY_SECONDS,
          reservation,
          RESERVATION_SECONDS,
          SUBUNITS_PER_PO,
          accountKey,
        ],
        queryOptions(signal),
      )
      if (rows.length === 0) {
        return null
      }
      return async (apiSpent, unmeteredCancellation) => {
        const cancellationCharge = unmeteredCancellation ? SUBUNITS_PER_HUNDREDTH_PO : 0
        const billable = billablePoSubunits(apiSpent) + cancellationCharge
        const params = [key, reservation, billable, apiSpent]
        const settle = () =>
          sql.query(
            mode === 'summary' ? SETTLE_SUMMARY : SETTLE_FOREGROUND,
            mode === 'summary' ? [...params, accountKey, DAY_SECONDS] : params,
            queryOptions(AbortSignal.timeout(QUERY_TIMEOUT)),
          )
        await settle().catch(settle)
      }
    },
    async saveDefault(limit, signal) {
      await save('default', limit, signal)
    },
    async saveUser(id, limit, signal) {
      if (limit === null) {
        await sql.query(
          'DELETE FROM companion_daily_po_limits WHERE scope = $1',
          [userScope(id)],
          queryOptions(signal),
        )
      } else {
        await save(userScope(id), limit === 'unlimited' ? UNLIMITED_LIMIT : limit, signal)
      }
    },
  }
}
