import {neon, type NeonQueryFunction} from '@neondatabase/serverless'
import {z} from 'zod'
import {MAXIMUM_ACCOUNT_MEMORIES, MEMORY_CATEGORIES} from '../../companion/memory.js'
import {MEMORY_ACCOUNT_LOCK, writeQueuedMemories} from './postgres-memory-write.js'
import type {CompanionMemoryStore} from './types.js'

const QUERY_TIMEOUT_MS = 4_000
const SEARCH_LIMIT = 8
const MINIMUM_TEXT_SIMILARITY = 0.23
const MAXIMUM_VECTOR_DISTANCE = 0.5
const RECENT_LIMIT = 24
const PENDING_LIMIT = 24
const PAGE_SIZE = 24
const REVIEW_ACCOUNT_LIMIT = 100
const OUTBOX_LIMIT = 12
const pendingJobs = z.array(z.object({through: z.string(), userId: z.string()}))

const fact = z.object({category: z.enum(MEMORY_CATEGORIES), key: z.string(), text: z.string()})
const facts = z.array(fact)
const references = z.array(fact.extend({id: z.string(), sourceId: z.uuid()}))
const storedMemories = z.array(z.object({id: z.string(), text: z.string()}))
const pendingRows = z.array(
  z.object({
    id: z.string(),
    sourceId: z.uuid(),
    text: z.string(),
    userId: z.string(),
  }),
)

const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])},
})

const applyPending = async (
  sql: NeonQueryFunction<false, false>,
  account: string | undefined,
  signal: AbortSignal,
) => {
  const jobs = pendingJobs.parse(
    await sql.query(
      `SELECT through_id::text AS through, user_id AS "userId" FROM companion_memory_outbox
     WHERE ($1::text IS NULL OR user_id = $1) AND retry_at <= clock_timestamp()
     ORDER BY retry_at, through_id LIMIT $2`,
      [account ?? null, OUTBOX_LIMIT],
      queryOptions(signal),
    ),
  )
  const saved: z.infer<typeof pendingRows> = []
  for (const {through, userId} of jobs) {
    signal.throwIfAborted()
    // Preserve the order of pending changes within an account and bound the database concurrency.
    try {
      // oxlint-disable-next-line no-await-in-loop
      const rows = await writeQueuedMemories(
        sql,
        userId,
        through,
        queryOptions(signal).fetchOptions.signal,
      )
      saved.push(...pendingRows.parse(rows))
    } catch {
      signal.throwIfAborted()
      console.warn('companion_memory_write_pending')
      // oxlint-disable-next-line no-await-in-loop
      await sql.query(
        "UPDATE companion_memory_outbox SET retry_at = now() + interval '15 seconds' WHERE through_id = $1::bigint",
        [through],
        queryOptions(signal),
      )
    }
  }
  return saved
}

const deleteMemory = async (
  sql: NeonQueryFunction<false, false>,
  userId: string,
  id: string,
  signal: AbortSignal,
) => {
  await sql.transaction(
    (transaction) => [
      transaction.query(MEMORY_ACCOUNT_LOCK, [userId]),
      transaction.query(
        `WITH RECURSIVE selected AS (
              SELECT id FROM companion_memory
              WHERE user_id = $1 AND content_key = (
                SELECT content_key FROM companion_memory WHERE user_id = $1 AND id = $2::bigint
              )
              UNION
              SELECT alias.id FROM companion_memory AS alias JOIN selected
                ON alias.merged_into_id = selected.id
              WHERE alias.user_id = $1
            ), deleted AS (
              DELETE FROM companion_memory AS memory USING selected
              WHERE memory.user_id = $1 AND memory.id = selected.id
              RETURNING memory.memory_key, memory.content
            ), fingerprints AS (
              SELECT DISTINCT unnest(companion_memory_fingerprints(memory_key, content)) AS fingerprint
              FROM deleted
            )
            INSERT INTO companion_memory_deletion AS previous (user_id, fingerprint, deleted_at)
            SELECT $1, fingerprint, clock_timestamp() FROM fingerprints
            ON CONFLICT (user_id, fingerprint) DO UPDATE
              SET deleted_at = GREATEST(previous.deleted_at, EXCLUDED.deleted_at)`,
        [userId, id],
      ),
    ],
    queryOptions(signal),
  )
}

export const createPostgresMemoryStore = (url: string): CompanionMemoryStore => {
  const sql = neon(url)
  return {
    applyPending: (userId, signal) => applyPending(sql, userId, signal),
    delete: (userId, id, signal) => deleteMemory(sql, userId, id, signal),
    async index(memories, signal) {
      await sql.query(
        `UPDATE companion_memory AS memory
        SET embedding = indexed.embedding::text::vector
        FROM jsonb_to_recordset($1::jsonb) AS indexed(id bigint, "userId" text, "sourceId" uuid, embedding jsonb)
        WHERE memory.id = indexed.id AND memory.user_id = indexed."userId"
          AND memory.source_id = indexed."sourceId" AND memory.embedding IS NULL AND memory.archived_at IS NULL`,
        [JSON.stringify(memories)],
        queryOptions(signal),
      )
    },
    async list(userId, before, signal) {
      const rows = storedMemories.parse(
        await sql.query(
          `SELECT id::text, content AS text FROM companion_memory AS memory
          WHERE user_id = $1 AND archived_at IS NULL AND ($2::bigint IS NULL OR memory.id < $2::bigint)
          ORDER BY memory.id DESC LIMIT $3`,
          [userId, before, PAGE_SIZE + 1],
          queryOptions(signal),
        ),
      )
      const memories = rows.slice(0, PAGE_SIZE)
      return {memories, nextCursor: rows.length > PAGE_SIZE ? (memories.at(-1)?.id ?? null) : null}
    },
    async nearest(userId, embedding, signal) {
      const result = await sql.query(
        `SELECT category, memory_key AS key, content AS text FROM companion_memory
        WHERE user_id = $1 AND archived_at IS NULL AND embedding IS NOT NULL
          AND (embedding <=> $2::vector) <= $3
        ORDER BY embedding <=> $2::vector, observed_at DESC, id DESC LIMIT $4`,
        [userId, JSON.stringify(embedding), MAXIMUM_VECTOR_DISTANCE, SEARCH_LIMIT],
        queryOptions(signal),
      )
      return facts.parse(result)
    },
    async pending(signal) {
      const result = await sql.query(
        `SELECT id::text, user_id AS "userId", source_id AS "sourceId", content AS text FROM companion_memory
        WHERE archived_at IS NULL AND embedding IS NULL ORDER BY updated_at, id LIMIT $1`,
        [PENDING_LIMIT],
        queryOptions(signal),
      )
      return pendingRows.parse(result)
    },
    async recent(userId, signal) {
      const result = await sql.query(
        `WITH current AS (
          SELECT id, source_id, memory_key, category, content, observed_at FROM companion_memory
          WHERE user_id = $1 AND archived_at IS NULL ORDER BY observed_at DESC, id DESC LIMIT $2
        ) SELECT id::text, source_id AS "sourceId", category, memory_key AS key, content AS text
          FROM current ORDER BY observed_at DESC, id DESC
          LIMIT CASE WHEN (SELECT count(*) FROM current) >= $2 THEN $2 ELSE $3 END`,
        [userId, MAXIMUM_ACCOUNT_MEMORIES, RECENT_LIMIT],
        queryOptions(signal),
      )
      return references.parse(result)
    },
    async reconcile(signal) {
      await sql.query(
        `WITH changed_accounts AS (
          SELECT user_id FROM companion_memory WHERE archived_at IS NULL AND reviewed_at IS NULL
          GROUP BY user_id ORDER BY MIN(updated_at), user_id LIMIT $1
        ), ranked AS (
          SELECT memory.id, memory.source_id, row_number() OVER (
            PARTITION BY memory.user_id, memory.content_key
            ORDER BY memory.observed_at DESC, memory.id DESC
          ) AS rank
          FROM companion_memory AS memory JOIN changed_accounts USING (user_id)
          WHERE memory.archived_at IS NULL
        )
        UPDATE companion_memory AS memory
        SET reviewed_at = now(), archived_at = CASE WHEN ranked.rank > 1 THEN now() ELSE NULL END
        FROM ranked WHERE memory.id = ranked.id AND memory.source_id = ranked.source_id
          AND memory.archived_at IS NULL AND (memory.reviewed_at IS NULL OR ranked.rank > 1)`,
        [REVIEW_ACCOUNT_LIMIT],
        queryOptions(signal),
      )
    },
    async search(userId, query, signal) {
      const [row] = await sql.query(
        `WITH active AS (
          SELECT category, memory_key, content, embedding, observed_at, id FROM companion_memory
          WHERE user_id = $1 AND archived_at IS NULL
        ), ranked AS (
          SELECT category, memory_key AS key, content AS text, observed_at, id,
            greatest(similarity(content, $2), word_similarity(content, $2), word_similarity($2, content)) AS score
          FROM active
        ), matches AS (
          SELECT category, key, text, score, observed_at, id FROM ranked WHERE score >= $3
          ORDER BY score DESC, observed_at DESC, id DESC LIMIT $4
        ) SELECT EXISTS(SELECT 1 FROM active WHERE embedding IS NOT NULL) AS "hasVectors",
          EXISTS(SELECT 1 FROM companion_memory_outbox
            WHERE user_id = $1 AND retry_at <= clock_timestamp()) AS "hasDueWrites",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('category', category, 'key', key, 'text', text)
            ORDER BY score DESC, observed_at DESC, id DESC) FROM matches), '[]'::jsonb) AS matches`,
        [userId, query, MINIMUM_TEXT_SIMILARITY, SEARCH_LIMIT],
        queryOptions(signal),
      )
      return z
        .object({hasDueWrites: z.boolean(), hasVectors: z.boolean(), matches: facts})
        .parse(row)
    },
  }
}
