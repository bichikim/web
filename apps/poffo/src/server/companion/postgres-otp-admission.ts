import {randomBytes} from 'node:crypto'
import {neon} from '@neondatabase/serverless'
import {rateLimitHash} from './postgres-rate-limit.js'
import type {CompanionOtpAdmission} from './types.js'

const QUERY_TIMEOUT = 4000
const DAY_MS = 86_400_000
const ADMISSION_TTL_DAYS = 30
const TOKEN_BYTES = 32
const queryOptions = () => ({fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT)}})

export const createPostgresOtpAdmission = (url: string): CompanionOtpAdmission => {
  const sql = neon(url)
  return {
    async has(token, email) {
      const rows = await sql.query(
        `SELECT 1 FROM companion_otp_admission
         WHERE token_hash = $1 AND email_hash = $2 AND expires_at > now()`,
        [rateLimitHash(token), rateLimitHash(email)],
        queryOptions(),
      )
      return rows.length > 0
    },
    async issue(email) {
      const token = randomBytes(TOKEN_BYTES).toString('base64url')
      const expires = new Date(Date.now() + ADMISSION_TTL_DAYS * DAY_MS)
      await sql.transaction(
        [
          sql.query(
            'INSERT INTO companion_otp_admission (token_hash, email_hash, expires_at) VALUES ($1, $2, $3)',
            [rateLimitHash(token), rateLimitHash(email), expires.toISOString()],
          ),
          sql.query(
            `DELETE FROM companion_otp_admission WHERE token_hash IN (
              SELECT token_hash FROM companion_otp_admission WHERE expires_at <= now()
              ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
            )`,
          ),
        ],
        queryOptions(),
      )
      return {expires, token}
    },
  }
}
