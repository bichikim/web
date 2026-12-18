import {Buffer} from 'node:buffer'
import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {
  conversationTurn,
  EMPTY_CONVERSATION_GENERATION,
} from '../../companion/conversation-archive.js'
import type {NarrationFrame} from '../../companion/reply-stream.js'
import {CONVERSATION_ROOM_PREFIX} from '../../companion/conversation-rooms.js'
import {compressVoiceArchive, expandVoiceArchive} from './voice-archive-codec.js'

const QUERY_TIMEOUT_MS = 5_000
const options = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])},
})
const saved = z.object({
  answer: conversationTurn.shape.answer,
  characterId: z.string(),
  encoded: z.string().nullable(),
  generation: z.uuid(),
  opusTimeline: z.unknown().nullable(),
})

const encodeArchive = async (frames: readonly NarrationFrame[]) => {
  try {
    const {encodeOpusArchive} = await import('./opus-voice-archive.js')
    return await encodeOpusArchive(frames)
  } catch {
    console.warn('companion_opus_voice_archive_fallback')
    return {audio: await compressVoiceArchive(frames), timeline: null}
  }
}

const decodeArchive = async (audio: Buffer, timeline: unknown) => {
  if (timeline === null) {
    return expandVoiceArchive(audio)
  }
  const {decodeOpusArchive} = await import('./opus-voice-archive.js')
  return decodeOpusArchive(audio, timeline)
}

export interface VoiceArchiveKey {
  readonly userId: string
  readonly characterId: string
  readonly generation: string
  readonly clipId: string
}

export interface VoiceArchiveLease {
  readonly key: VoiceArchiveKey & {readonly speakerKey: string}
  readonly token: string
}

export class VoiceArchiveFullError extends Error {}

export const createPostgresVoiceArchive = (url: string) => {
  const sql = neon(url)
  return {
    async claim(
      key: VoiceArchiveLease['key'],
      signal: AbortSignal,
    ): Promise<VoiceArchiveLease | undefined> {
      const {characterId, clipId, generation, speakerKey, userId} = key
      const token = crypto.randomUUID()
      const [row] = await sql
        .query(
          `SELECT companion_claim_conversation_voice_variant($1, $2, $3::uuid, $4::uuid, $5, $6::uuid) AS lease
         WHERE ($2 NOT LIKE '${CONVERSATION_ROOM_PREFIX}%' OR EXISTS (
           SELECT 1 FROM companion_conversation WHERE user_id = $1 AND character_id = $2
         ))`,
          [userId, characterId, generation, clipId, speakerKey, token],
          options(signal),
        )
        .catch((cause: unknown) => {
          if (cause instanceof Error && 'code' in cause && cause.code === 'PF002') {
            throw new VoiceArchiveFullError('Companion voice archive is full', {cause})
          }
          throw cause
        })
      return row?.lease === token ? {key, token} : undefined
    },
    async read(userId: string, clipId: string, signal: AbortSignal, speakerKey?: string) {
      const source =
        speakerKey === undefined
          ? 'companion_conversation_audio'
          : 'companion_conversation_voice_variant'
      const speaker = speakerKey === undefined ? '' : 'AND audio.speaker_key = $3'
      const rows = await sql.query(
        `SELECT turn.answer, scope.character_id AS "characterId", scope.generation,
           encode(audio.frames, 'base64') AS encoded, audio.opus_timeline AS "opusTimeline"
         FROM companion_conversation_turn turn JOIN companion_conversation scope USING (user_id, character_id)
         LEFT JOIN ${source} audio
           ON audio.user_id = scope.user_id AND audio.character_id = scope.character_id
           AND audio.generation = scope.generation AND audio.clip_id = $2::uuid
           ${speaker}
         WHERE turn.user_id = $1
           AND coalesce(turn.answer->>'voiceClipId', turn.request_id::text) = ($2::uuid)::text
         LIMIT 2`,
        speakerKey === undefined ? [userId, clipId] : [userId, clipId, speakerKey],
        options(signal),
      )
      if (rows.length !== 1) {
        return undefined
      }
      const {answer, characterId, encoded, generation, opusTimeline} = saved.parse(rows[0])
      const audio = encoded === null ? undefined : Buffer.from(encoded, 'base64')
      const stored = audio === undefined ? undefined : await decodeArchive(audio, opusTimeline)
      return {
        answer,
        frames: stored,
        key: {characterId, clipId, generation, userId} satisfies VoiceArchiveKey,
      }
    },
    async release({key: {clipId, speakerKey, userId}, token}: VoiceArchiveLease) {
      await sql.query(
        `DELETE FROM companion_conversation_voice_variant
         WHERE user_id = $1 AND clip_id = $2::uuid AND speaker_key = $3 AND lease_id = $4::uuid`,
        [userId, clipId, speakerKey, token],
        options(AbortSignal.timeout(QUERY_TIMEOUT_MS)),
      )
    },
    async save(
      {key: {characterId, clipId, generation, speakerKey, userId}, token}: VoiceArchiveLease,
      frames: readonly NarrationFrame[],
    ) {
      const archive = await encodeArchive(frames)
      const encoded = archive.audio.toString('base64')
      const timeline = archive.timeline === null ? null : JSON.stringify(archive.timeline)
      await sql.transaction(
        [
          sql`SELECT companion_save_conversation_voice_variant(
            ${userId}, ${characterId}, ${generation}::uuid, ${clipId}::uuid, ${speakerKey},
            ${token}::uuid, decode(${encoded}, 'base64'), ${timeline}::jsonb
          )`,
          sql`DELETE FROM companion_conversation_voice_variant audio WHERE audio.user_id = ${userId}
              AND audio.character_id = ${characterId} AND audio.created_at < now() - interval '7 days'
              AND NOT EXISTS (SELECT 1 FROM companion_conversation_turn turn
                WHERE turn.user_id = audio.user_id AND turn.character_id = audio.character_id
                AND coalesce(turn.answer->>'voiceClipId', turn.request_id::text) = audio.clip_id::text)`,
        ],
        {fetchOptions: {signal: AbortSignal.timeout(QUERY_TIMEOUT_MS)}},
      )
    },
    async scope(
      userId: string,
      characterId: string,
      clipId: string,
      signal: AbortSignal,
    ): Promise<VoiceArchiveKey> {
      const [scope] = await sql.query(
        `SELECT generation FROM companion_conversation WHERE user_id = $1 AND character_id = $2`,
        [userId, characterId],
        options(signal),
      )
      return {
        characterId,
        clipId,
        generation: z.uuid().parse(scope?.generation ?? EMPTY_CONVERSATION_GENERATION),
        userId,
      }
    },
  }
}
