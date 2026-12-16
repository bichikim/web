import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {fishVoiceModel, voiceSettings} from '../../companion/voice-settings.js'
import type {CompanionVoiceQueue, CompanionVoiceSlot} from './types.js'

const MAXIMUM_WAIT_MS = 3_000
const RELEASE_CHECK_MS = 350
const QUERY_TIMEOUT_MS = 1_500
const admission = z.discriminatedUnion('state', [
  z.object({model: fishVoiceModel, state: z.literal('acquired')}),
  z.object({state: z.literal('waiting')}),
  z.object({state: z.literal('full')}),
])

const queryOptions = (signal: AbortSignal = AbortSignal.timeout(QUERY_TIMEOUT_MS)) => ({
  fetchOptions: {signal},
})

const waitForRelease = (signal: AbortSignal, released: AbortSignal) => {
  // Same-process releases notify immediately. Other instances are observed through the HTTP driver.
  const ready = AbortSignal.any([signal, released, AbortSignal.timeout(RELEASE_CHECK_MS)])
  return ready.aborted
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        ready.addEventListener('abort', () => resolve(), {once: true})
      })
}

export const createPostgresVoiceQueue = (url: string): CompanionVoiceQueue => {
  const sql = neon(url)
  let released = new AbortController()
  return {
    async acquire(userId, request): Promise<CompanionVoiceSlot | null> {
      const id = crypto.randomUUID()
      const signal = AbortSignal.any([request, AbortSignal.timeout(MAXIMUM_WAIT_MS)])
      const release = async () => {
        try {
          const deleted = await sql.query(
            'DELETE FROM companion_voice_ticket WHERE id = $1::uuid RETURNING id',
            [id],
            queryOptions(),
          )
          if (deleted.length > 0) {
            released.abort()
            released = new AbortController()
          }
        } catch (cause) {
          // Expiry also releases the slot when the database or server is unavailable.
          console.warn(
            'companion_voice_slot_release_failed',
            cause instanceof Error ? cause.name : 'unknown',
          )
        }
      }
      let acquired = false
      try {
        // oxlint-disable no-await-in-loop -- Admission must finish before the next attempt.
        while (!signal.aborted) {
          const available = released.signal
          const [row] = await sql.query(
            'SELECT state, model FROM companion_claim_voice($1::uuid, $2)',
            [id, userId],
            queryOptions(signal),
          )
          const result = admission.parse(row)
          if (result.state === 'acquired' && !signal.aborted) {
            acquired = true
            return {model: result.model, release}
          }
          if (result.state === 'full') {
            return null
          }
          await waitForRelease(signal, available)
        }
        // oxlint-enable no-await-in-loop
        return null
      } catch (cause) {
        if (!signal.aborted) {
          throw cause
        }
        return null
      } finally {
        if (!acquired) {
          await release()
        }
      }
    },
    async read(signal) {
      const [row] = await sql.query(
        'SELECT model, concurrency FROM companion_voice_settings WHERE singleton',
        [],
        queryOptions(AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])),
      )
      return voiceSettings.parse(row)
    },
    async save({concurrency, model}, signal) {
      await sql.query(
        'UPDATE companion_voice_settings SET model = $1, concurrency = $2 WHERE singleton',
        [model, concurrency],
        queryOptions(AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])),
      )
    },
  }
}
