import type {NeonQueryFunction} from '@neondatabase/serverless'
import {MAXIMUM_ACCOUNT_MEMORIES} from '../../companion/memory.js'
import type {CompanionMemoryRetirement, CompanionMemoryWrite} from './types.js'

export const MEMORY_ACCOUNT_LOCK =
  "SELECT pg_advisory_xact_lock(hashtextextended('poffo:memory:' || $1, 0))"

const RETIRE_MEMORIES = `UPDATE companion_memory AS memory
  SET archived_at = clock_timestamp(), observed_at = GREATEST(memory.observed_at, clock_timestamp()),
    merged_into_id = (action.keep->>'id')::bigint, embedding = NULL
  FROM jsonb_to_recordset($2::jsonb) AS action(id bigint, "sourceId" uuid, keep jsonb)
  WHERE memory.user_id = $1 AND memory.id = action.id AND memory.source_id = action."sourceId"
    AND memory.archived_at IS NULL AND (
      SELECT count(*) FROM companion_memory WHERE user_id = $1 AND archived_at IS NULL
    ) >= $3::int
    AND (action.keep IS NULL OR EXISTS (
      SELECT 1 FROM companion_memory AS retained
      WHERE retained.user_id = $1 AND retained.id = (action.keep->>'id')::bigint
        AND retained.source_id = (action.keep->>'sourceId')::uuid AND retained.archived_at IS NULL
    ))`

const WRITE_MEMORIES = `WITH candidates AS (
  SELECT * FROM jsonb_to_recordset($2::jsonb) AS candidate(
    key text, category text, text text, evidence text, "sourceId" uuid,
    "observedAt" double precision, priority int
  )
  WHERE NOT EXISTS (
    SELECT 1 FROM companion_memory_deletion AS deletion
    WHERE deletion.user_id = $1
      AND deletion.fingerprint = ANY(companion_memory_fingerprints(candidate.key, candidate.text))
      AND deletion.deleted_at >= to_timestamp(candidate."observedAt" / 1000)
  )
), incoming AS (
  SELECT DISTINCT ON (key) * FROM candidates
  ORDER BY key, "observedAt" DESC, priority
), distinct_content AS (
  SELECT DISTINCT ON (companion_memory_text_key(text)) * FROM incoming
  ORDER BY companion_memory_text_key(text), priority
), eligible AS (
  SELECT candidate.*, previous.id IS NOT NULL AND previous.archived_at IS NULL AS replaces_active
  FROM distinct_content AS candidate
  LEFT JOIN companion_memory AS previous ON previous.user_id = $1 AND previous.memory_key = candidate.key
  WHERE (previous.id IS NULL OR (previous.source_id <> candidate."sourceId"
    AND previous.observed_at < to_timestamp(candidate."observedAt" / 1000))) AND NOT EXISTS (
    SELECT 1 FROM companion_memory AS stored
    WHERE stored.user_id = $1 AND stored.archived_at IS NULL
      AND stored.content_key = companion_memory_text_key(candidate.text)
  )
), ranked AS (
  SELECT *, row_number() OVER (PARTITION BY replaces_active ORDER BY priority) AS position
  FROM eligible
), available AS (
  SELECT GREATEST(0, $3::int - count(*)) AS slots FROM companion_memory
  WHERE user_id = $1 AND archived_at IS NULL
), saved AS (
  INSERT INTO companion_memory AS memory (
    user_id, memory_key, category, content, evidence, source_id, observed_at
  ) SELECT $1, candidate.key, candidate.category, candidate.text, candidate.evidence,
      candidate."sourceId", to_timestamp(candidate."observedAt" / 1000)
    FROM ranked AS candidate CROSS JOIN available
    WHERE candidate.replaces_active OR candidate.position <= available.slots
  ON CONFLICT (user_id, memory_key) DO UPDATE
    SET category = EXCLUDED.category, content = EXCLUDED.content, evidence = EXCLUDED.evidence,
      source_id = EXCLUDED.source_id, observed_at = EXCLUDED.observed_at, updated_at = now(),
      reviewed_at = NULL, archived_at = NULL, merged_into_id = NULL,
      embedding = CASE WHEN memory.content = EXCLUDED.content THEN memory.embedding ELSE NULL END
    WHERE memory.source_id <> EXCLUDED.source_id AND memory.observed_at < EXCLUDED.observed_at
  RETURNING id, user_id, source_id, content, embedding
) SELECT id::text, user_id AS "userId", source_id AS "sourceId", content AS text
FROM saved WHERE embedding IS NULL`

interface MemoryBatch {
  readonly memories: readonly CompanionMemoryWrite[]
  readonly retirements: readonly CompanionMemoryRetirement[]
  readonly userId: string
}

export const writeAccountMemories = async (
  sql: NeonQueryFunction<false, false>,
  {memories, retirements, userId}: MemoryBatch,
  signal: AbortSignal,
) => {
  const ordered = memories.map((memory, priority) => ({...memory, priority}))
  const results = await sql.transaction(
    (transaction) => [
      transaction.query(MEMORY_ACCOUNT_LOCK, [userId]),
      ...(retirements.length === 0
        ? []
        : [
            transaction.query(RETIRE_MEMORIES, [
              userId,
              JSON.stringify(retirements),
              MAXIMUM_ACCOUNT_MEMORIES,
            ]),
          ]),
      transaction.query(WRITE_MEMORIES, [
        userId,
        JSON.stringify(ordered),
        MAXIMUM_ACCOUNT_MEMORIES,
      ]),
    ],
    {fetchOptions: {signal}},
  )
  return results.at(-1)
}
