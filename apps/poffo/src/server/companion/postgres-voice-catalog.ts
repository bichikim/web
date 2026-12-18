import {neon} from '@neondatabase/serverless'
import {adminVoiceCatalog, fishReferenceId} from '../../companion/voice-catalog.js'
import type {CompanionVoiceCatalog} from './types.js'

const QUERY_TIMEOUT_MS = 4_000
const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])},
})

export const createPostgresVoiceCatalog = (url: string): CompanionVoiceCatalog => {
  const sql = neon(url)
  return {
    async read(signal) {
      const [row] = await sql.query(
        `SELECT
          settings.default_voice_profile_id AS "defaultVoiceProfileId",
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', id, 'name', name, 'referenceId', reference_id, 'enabled', enabled
          ) ORDER BY position) FROM companion_voice_profile), '[]'::jsonb) AS voices
         FROM companion_voice_settings settings WHERE singleton`,
        [],
        queryOptions(signal),
      )
      return adminVoiceCatalog.parse(row)
    },
    async resolve(selectedVoice, useLegacyDefault, signal) {
      const [row] = await sql.query(
        `SELECT profile.reference_id AS "referenceId"
         FROM companion_voice_profile profile CROSS JOIN companion_voice_settings settings
         WHERE profile.enabled AND settings.singleton
           AND (NOT $2::boolean OR profile.id = $1::uuid OR profile.id = settings.default_voice_profile_id)
         ORDER BY (profile.id = $1::uuid) DESC NULLS LAST,
           (profile.id = settings.default_voice_profile_id) DESC NULLS LAST, profile.position
         LIMIT 1`,
        [selectedVoice ?? null, useLegacyDefault],
        queryOptions(signal),
      )
      return row === undefined ? undefined : fishReferenceId.parse(row.referenceId)
    },
    async update(update, signal) {
      const [statement, values] = updateStatement(update)
      const [, result] = await sql.transaction(
        [
          sql`SELECT singleton FROM companion_voice_settings WHERE singleton FOR UPDATE`,
          sql.query(statement, values),
        ],
        queryOptions(signal),
      )
      return result.length > 0
    },
  }
}

const updateStatement = (
  update: Parameters<CompanionVoiceCatalog['update']>[0],
): [string, unknown[]] => {
  switch (update.action) {
    case 'register':
      return [
        `INSERT INTO companion_voice_profile (name, reference_id)
         VALUES ($1, $2)
         ON CONFLICT (reference_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [update.name, update.referenceId],
      ]
    case 'set-default':
      return [
        `UPDATE companion_voice_settings SET default_voice_profile_id = $1::uuid WHERE singleton
           AND EXISTS (SELECT 1 FROM companion_voice_profile WHERE id = $1::uuid AND enabled)
         RETURNING singleton`,
        [update.id],
      ]
    case 'set-enabled':
      return [
        `WITH updated AS (
           UPDATE companion_voice_profile SET enabled = $2::boolean WHERE id = $1::uuid RETURNING id
         ), cleared AS (
           UPDATE companion_voice_settings SET default_voice_profile_id = NULL
           WHERE singleton AND NOT $2::boolean
             AND default_voice_profile_id IN (SELECT id FROM updated)
         ) SELECT id FROM updated`,
        [update.id, update.enabled],
      ]
  }
}
