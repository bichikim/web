import {type TransactionSql} from 'postgres'
import {WAITING_ROOM_LIFETIME_MS} from './rooms'

export async function reclaimStoredRoom(
  transaction: TransactionSql,
  scope: string,
  now: number,
): Promise<string | undefined> {
  const cutoff = now - WAITING_ROOM_LIFETIME_MS
  const [reclaimed] = await transaction<{code: string}[]>`
    WITH candidate AS (
      SELECT room.code
      FROM castline.rooms AS room
      CROSS JOIN LATERAL (
        SELECT
          (state->>'lastActiveAt')::bigint AS last_active,
          (state->>'lastProgressAt')::bigint AS last_progress,
          EXISTS (
            SELECT 1 FROM jsonb_array_elements(state->'agents') AS agent
            WHERE agent->>0 IN (state#>>'{seats,controllers,wizard}', state#>>'{seats,controllers,opponent}')
              AND (agent->>1)::bigint > ${now}
          ) AS has_agent
      ) AS presence
      WHERE room.scope = ${scope}
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(room.state->'leases') AS lease
          WHERE lease->1->>'token' IS NOT NULL AND (lease->1->>'expires')::bigint > ${now}
        )
        AND (presence.last_progress < ${cutoff} OR (presence.last_active < ${cutoff} AND NOT presence.has_agent))
      ORDER BY
        CASE WHEN presence.last_active < ${cutoff} AND NOT presence.has_agent THEN 0 ELSE 1 END,
        CASE WHEN presence.last_active < ${cutoff} AND NOT presence.has_agent
          THEN presence.last_active ELSE presence.last_progress END,
        room.code
      LIMIT 1 FOR UPDATE OF room SKIP LOCKED
    )
    DELETE FROM castline.rooms AS room USING candidate
    WHERE room.scope = ${scope} AND room.code = candidate.code
    RETURNING room.code
  `
  return reclaimed?.code
}
