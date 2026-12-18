import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import type {CompanionCodeDelivery} from './types.js'

const QUERY_TIMEOUT = 4000
const DELIVERY_LEASE_SECONDS = 20
const RESEND_SECONDS = 60
const queryOptions = () => ({fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT)}})
const deliveryState = z.object({
  kind: z.enum(['delivery_pending', 'limit', 'recent_code']),
  retryAfterSeconds: z.int().positive(),
})

export const createPostgresCodeDelivery = (url: string): CompanionCodeDelivery => {
  const sql = neon(url)
  return async (mailbox, address) => {
    const lease = crypto.randomUUID()
    const [rows] = await sql.transaction(
      [
        sql.query(
          `INSERT INTO companion_code_deliveries (mailbox_hash, address_hash, reservation, expires_at)
         VALUES ($1, $2, $3::uuid, now() + make_interval(secs => $4::integer))
         ON CONFLICT (mailbox_hash) DO UPDATE
           SET address_hash = EXCLUDED.address_hash, reservation = EXCLUDED.reservation,
               expires_at = EXCLUDED.expires_at
         WHERE companion_code_deliveries.expires_at <= now()
         RETURNING mailbox_hash`,
          [mailbox, address, lease, DELIVERY_LEASE_SECONDS],
        ),
        sql.query(
          `DELETE FROM companion_code_deliveries WHERE mailbox_hash IN (
           SELECT mailbox_hash FROM companion_code_deliveries WHERE expires_at <= now()
           ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
         )`,
        ),
      ],
      queryOptions(),
    )
    if (rows.length === 0) {
      const [row] = await sql.query(
        `SELECT CASE WHEN reservation IS NOT NULL THEN 'delivery_pending'
                     WHEN address_hash = $2 THEN 'recent_code' ELSE 'limit' END AS kind,
                GREATEST(1, ceil(extract(epoch FROM expires_at - now())))::integer AS "retryAfterSeconds"
         FROM companion_code_deliveries WHERE mailbox_hash = $1 AND expires_at > now()`,
        [mailbox, address],
        queryOptions(),
      )
      return row === undefined ? {kind: 'limit', retryAfterSeconds: 1} : deliveryState.parse(row)
    }
    return {
      async finish(delivered) {
        if (delivered) {
          await sql.query(
            `UPDATE companion_code_deliveries SET reservation = NULL,
              expires_at = now() + make_interval(secs => $3::integer)
             WHERE mailbox_hash = $1 AND reservation = $2::uuid`,
            [mailbox, lease, RESEND_SECONDS],
            queryOptions(),
          )
        } else {
          await sql.query(
            'DELETE FROM companion_code_deliveries WHERE mailbox_hash = $1 AND reservation = $2::uuid',
            [mailbox, lease],
            queryOptions(),
          )
        }
      },
      kind: 'send',
    }
  }
}
