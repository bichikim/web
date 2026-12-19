import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {rateLimitHash} from './postgres-rate-limit.js'
import type {CompanionOtpDispatch, OtpDispatchDecision} from './types.js'

const QUERY_TIMEOUT = 4000
const queryOptions = () => ({fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT)}})
const rowSchema = z.discriminatedUnion('kind', [
  z.object({id: z.string(), kind: z.literal('dispatch'), origin: z.url(), recipient: z.email()}),
  z.object({kind: z.literal('empty')}),
  z.object({
    kind: z.enum(['queued', 'limit', 'recent_code', 'delivery_pending']),
    retryAfterSeconds: z.int().positive(),
  }),
])

export const createPostgresOtpDispatch = (url: string): CompanionOtpDispatch => {
  const sql = neon(url)
  return {
    async cancel(address) {
      await sql.query('SELECT companion_cancel_otp_dispatch($1)', [address], queryOptions())
    },
    async claim(input): Promise<OtpDispatchDecision> {
      const [row] = await sql.query(
        `SELECT kind, retry_seconds AS "retryAfterSeconds", dispatch_id AS id, recipient, request_origin AS origin
         FROM companion_claim_otp_dispatch($1,$2,$3,$4,$5,$6,$7,$8::uuid)`,
        [
          input?.email ?? null,
          input?.origin ?? null,
          input?.mailbox ?? null,
          input?.address ?? null,
          input === undefined ? null : rateLimitHash(input.clientAddress),
          input?.proven ?? false,
          input?.queueEnabled ?? false,
          crypto.randomUUID(),
        ],
        queryOptions(),
      )
      const result = rowSchema.parse(row)
      if (result.kind === 'dispatch') {
        return {email: result.recipient, id: result.id, kind: result.kind, origin: result.origin}
      }
      return result
    },
    async finish(id, delivered, retryAfterSeconds) {
      await sql.query(
        'SELECT companion_finish_otp_dispatch($1::bigint,$2,$3)',
        [id, delivered, retryAfterSeconds],
        queryOptions(),
      )
    },
    async stats() {
      const [row] = await sql.query(
        `WITH active_window AS (
          SELECT count, expires_at FROM companion_rate_limits WHERE key_hash = $1 AND expires_at > now()
        ), dispatch AS (
          SELECT *, claimed_at >= (SELECT expires_at - interval '1 hour' FROM active_window) AS current_window,
            expires_at > now() AND claimed_at IS NULL AS pending
          FROM companion_otp_dispatch
        )
        SELECT
          coalesce((SELECT count FROM active_window), 0) AS "windowUsed",
          (SELECT expires_at FROM active_window) AS "windowEndsAt",
          (count(*) FILTER (WHERE current_window AND NOT returning_user))::int AS "newAttempts",
          (count(*) FILTER (WHERE current_window AND returning_user))::int AS "returningAttempts",
          (count(*) FILTER (WHERE current_window AND NOT returning_user AND delivered))::int AS "newSent",
          (count(*) FILTER (WHERE current_window AND returning_user AND delivered))::int AS "returningSent",
          (count(*) FILTER (WHERE current_window AND used_reserve))::int AS "reservedAttempts",
          (count(*) FILTER (WHERE pending AND NOT returning_user))::int AS "newQueued",
          (count(*) FILTER (WHERE pending AND returning_user))::int AS "returningQueued",
          (count(*) FILTER (WHERE pending AND NOT may_use_reserve))::int AS "ordinaryQueued",
          (count(*) FILTER (WHERE pending AND may_use_reserve))::int AS "reservedEligibleQueued"
        FROM dispatch`,
        [rateLimitHash('auth:send:global:hour')],
        queryOptions(),
      )
      return row ?? {}
    },
  }
}
