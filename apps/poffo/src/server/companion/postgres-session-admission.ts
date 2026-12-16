import {neon} from '@neondatabase/serverless'
import {rateLimitHash} from './postgres-rate-limit.js'

const TIMEOUT_MS = 4000
const queryOptions = () => ({fetchOptions: {signal: AbortSignal.timeout(TIMEOUT_MS)}})

/** Stores admission history, never proof of account authentication. */
export const createPostgresSessionAdmission = (url: string) => {
  const sql = neon(url)
  return {
    async forget(session: string) {
      await sql.query(
        'DELETE FROM companion_session_admission WHERE session_hash = $1',
        [rateLimitHash(session)],
        queryOptions(),
      )
    },
    async has(session: string) {
      const rows = await sql.query(
        'SELECT 1 FROM companion_session_admission WHERE session_hash = $1 AND expires_at > now()',
        [rateLimitHash(session)],
        queryOptions(),
      )
      return rows.length > 0
    },
    async remember(session: string) {
      await sql.transaction(
        [
          sql.query(
            `INSERT INTO companion_session_admission (session_hash, expires_at)
             VALUES ($1, now() + interval '7 days')
             ON CONFLICT (session_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
            [rateLimitHash(session)],
          ),
          sql.query(
            `DELETE FROM companion_session_admission WHERE session_hash IN (
              SELECT session_hash FROM companion_session_admission WHERE expires_at <= now()
              ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
            )`,
          ),
        ],
        queryOptions(),
      )
    },
  }
}
