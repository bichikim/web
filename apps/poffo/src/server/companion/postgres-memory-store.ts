import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {MEMORY_CATEGORIES} from '../../companion/memory.js'
import type {CompanionMemoryStore} from './types.js'

const QUERY_TIMEOUT_MS = 4_000
const SEARCH_LIMIT = 8
const MINIMUM_TEXT_SIMILARITY = 0.23
const MAXIMUM_VECTOR_DISTANCE = 0.5
const RECENT_LIMIT = 24
const PENDING_LIMIT = 24
const REVIEW_ACCOUNT_LIMIT = 100

const fact = z.object({category: z.enum(MEMORY_CATEGORIES), key: z.string(), text: z.string()})
const facts = z.array(fact)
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

export const createPostgresMemoryStore = (url: string): CompanionMemoryStore => {
  const sql = neon(url)
  return {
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
        `SELECT category, memory_key AS key, content AS text FROM companion_memory
        WHERE user_id = $1 AND archived_at IS NULL ORDER BY observed_at DESC, id DESC LIMIT $2`,
        [userId, RECENT_LIMIT],
        queryOptions(signal),
      )
      return facts.parse(result)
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
    async save(userId, memories, signal) {
      const [, result] = await sql.transaction(
        (transaction) => [
          transaction`SELECT pg_advisory_xact_lock(hashtextextended('poffo:memory:' || ${userId}, 0))`,
          transaction.query(
            `WITH incoming AS (
          SELECT DISTINCT ON (key) key, category, text, evidence, "sourceId", "observedAt"
          FROM jsonb_to_recordset($2::jsonb) AS candidate(
            key text, category text, text text, evidence text, "sourceId" uuid, "observedAt" double precision
          )
          ORDER BY key, "observedAt" DESC, "sourceId"
        ), distinct_content AS (
          SELECT DISTINCT ON (companion_memory_text_key(text)) * FROM incoming
          ORDER BY companion_memory_text_key(text), "observedAt" DESC, "sourceId"
        ), saved AS (
          INSERT INTO companion_memory AS memory (
            user_id, memory_key, category, content, evidence, source_id, observed_at
          ) SELECT $1, candidate.key, candidate.category, candidate.text, candidate.evidence,
              candidate."sourceId", to_timestamp(candidate."observedAt" / 1000)
            FROM distinct_content AS candidate
            WHERE NOT EXISTS (
              SELECT 1 FROM companion_memory AS stored
              WHERE stored.user_id = $1 AND stored.archived_at IS NULL
                AND stored.content_key = companion_memory_text_key(candidate.text)
            )
          ON CONFLICT (user_id, memory_key) DO UPDATE
            SET category = EXCLUDED.category, content = EXCLUDED.content, evidence = EXCLUDED.evidence,
              source_id = EXCLUDED.source_id, observed_at = EXCLUDED.observed_at, updated_at = now(),
              reviewed_at = NULL, archived_at = NULL,
              embedding = CASE WHEN memory.content = EXCLUDED.content THEN memory.embedding ELSE NULL END
            WHERE memory.source_id <> EXCLUDED.source_id AND memory.observed_at < EXCLUDED.observed_at
          RETURNING id, user_id, source_id, content, embedding
        ) SELECT id::text, user_id AS "userId", source_id AS "sourceId", content AS text
        FROM saved WHERE embedding IS NULL`,
            [userId, JSON.stringify(memories)],
          ),
        ],
        queryOptions(signal),
      )
      return pendingRows.parse(result)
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
          COALESCE((SELECT jsonb_agg(jsonb_build_object('category', category, 'key', key, 'text', text)
            ORDER BY score DESC, observed_at DESC, id DESC) FROM matches), '[]'::jsonb) AS matches`,
        [userId, query, MINIMUM_TEXT_SIMILARITY, SEARCH_LIMIT],
        queryOptions(signal),
      )
      return z.object({hasVectors: z.boolean(), matches: facts}).parse(row)
    },
  }
}
