import {createHash} from 'node:crypto'
import {neon, type NeonQueryFunction} from '@neondatabase/serverless'
import {z} from 'zod'
import {
  CONVERSATION_PAGE_SIZE,
  conversationPage,
  conversationTurn,
  EMPTY_CONVERSATION_GENERATION,
  MAXIMUM_CONTEXT_TURNS,
  savedConversation,
} from '../../companion/conversation-archive.js'
import {
  CONVERSATION_ROOM_PREFIX,
  conversationRooms,
  FREE_CONVERSATION_ROOM_LIMIT,
} from '../../companion/conversation-rooms.js'
import type {CompanionSummaryCommit, ConversationWrite} from './types.js'

const QUERY_TIMEOUT_MS = 5_000
const MAXIMUM_RESTORE_CONTEXT_BYTES = 1_000_000
const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT_MS)])},
})

const turnFields = `id::text AS id, input, answer,
  jsonb_build_object('id', request_id, 'at', floor(extract(epoch FROM created_at) * 1000)) AS source`
const idResult = z.array(z.object({id: z.string().nullable()}))
const registeredConversation = `($2 NOT LIKE '${CONVERSATION_ROOM_PREFIX}%' OR EXISTS (
  SELECT 1 FROM companion_conversation WHERE user_id = $1 AND character_id = $2
))`

const roomKeys = (characterId: string, limit: number) => {
  const hash = createHash('sha256').update(characterId).digest('hex')
  return Array.from({length: limit}, (_, index) =>
    index === 0 ? characterId : `${CONVERSATION_ROOM_PREFIX}${index + 1}:${hash}`,
  )
}

const pageFromRows = (rows: readonly z.infer<typeof conversationTurn>[]) => {
  const turns = rows.slice(0, CONVERSATION_PAGE_SIZE)
  return {
    nextCursor: rows.length > CONVERSATION_PAGE_SIZE ? (turns.at(-1)?.id ?? null) : null,
    turns: [...turns].reverse(),
  }
}

const boundedContext = (rows: readonly z.infer<typeof conversationTurn>[]) => {
  const encoder = new TextEncoder()
  const context: (typeof rows)[number][] = []
  let bytes = 0
  for (const row of rows.slice(0, MAXIMUM_CONTEXT_TURNS)) {
    bytes += encoder.encode(JSON.stringify(row)).byteLength
    if (bytes > MAXIMUM_RESTORE_CONTEXT_BYTES) {
      break
    }
    context.push(row)
  }
  return context
}

const earlierCompactionPrefix = async (
  sql: NeonQueryFunction<false, false>,
  cursor: {
    userId: string
    characterId: string
    generation: string
    through: string | null
    before: string
  },
  signal: AbortSignal,
) =>
  boundedContext(
    z.array(conversationTurn).parse(
      await sql.query(
        `SELECT ${turnFields} FROM companion_conversation_turn AS turn
         WHERE turn.user_id = $1 AND turn.character_id = $2
           AND turn.id > coalesce($4::bigint, 0) AND turn.id < $5::bigint
           AND EXISTS (
             SELECT 1 FROM companion_conversation AS scope
             WHERE scope.user_id = $1 AND scope.character_id = $2 AND scope.generation = $3::uuid
               AND scope.compacted_through IS NOT DISTINCT FROM $4::bigint
           ) ORDER BY turn.id LIMIT $6`,
        [
          cursor.userId,
          cursor.characterId,
          cursor.generation,
          cursor.through,
          cursor.before,
          MAXIMUM_CONTEXT_TURNS,
        ],
        queryOptions(signal),
      ),
    ),
  )

const commitSummary = async (
  sql: NeonQueryFunction<false, false>,
  userId: string,
  summary: CompanionSummaryCommit,
  signal: AbortSignal,
) => {
  const {anchor, batch, previous, text} = summary
  const ordered = batch.memories.map((memory, priority) => ({...memory, priority}))
  const rows = idResult.parse(
    await sql.query(
      `WITH anchor AS MATERIALIZED (
           SELECT turn.id, turn.character_id, scope.generation FROM companion_conversation_turn AS turn
           JOIN companion_conversation AS scope USING (user_id, character_id)
           WHERE turn.user_id = $1 AND turn.request_id = $2::uuid LIMIT 2
         ), committed AS (
           UPDATE companion_conversation AS conversation SET compacted_through = anchor.id, summary = $4
           FROM anchor WHERE conversation.user_id = $1 AND conversation.character_id = anchor.character_id
             AND (SELECT count(*) FROM anchor) = 1
             AND conversation.generation = anchor.generation
             AND conversation.summary IS NOT DISTINCT FROM $3::text
             AND anchor.id > coalesce(conversation.compacted_through, 0)
           RETURNING conversation.compacted_through AS id, conversation.character_id, conversation.generation
         ), queued AS (
           INSERT INTO companion_memory_outbox (through_id, user_id, character_id, generation, memories, retirements)
           SELECT id, $1, character_id, generation, $5::jsonb, $6::jsonb FROM committed
           WHERE jsonb_array_length($5::jsonb) + jsonb_array_length($6::jsonb) > 0
           ON CONFLICT (through_id) DO NOTHING
         ) SELECT id::text FROM committed`,
      [
        userId,
        anchor,
        previous ?? null,
        text,
        JSON.stringify(ordered),
        JSON.stringify(batch.retirements),
      ],
      queryOptions(signal),
    ),
  )
  return rows[0]?.id ?? null
}

const accessRooms = async (
  sql: NeonQueryFunction<false, false>,
  userId: string,
  request: {readonly characterId: string; readonly create: number | undefined},
  signal: AbortSignal,
) => {
  const {characterId, create} = request
  const limit = FREE_CONVERSATION_ROOM_LIMIT
  const keys = roomKeys(characterId, limit)
  const room = create === undefined || create < 2 ? undefined : keys[create - 1]
  if (room !== undefined) {
    await sql.query(
      `INSERT INTO companion_conversation (user_id, character_id) VALUES ($1, $2)
           ON CONFLICT (user_id, character_id) DO NOTHING`,
      [userId, room],
      queryOptions(signal),
    )
  }
  const rows = await sql.query(
    `SELECT candidate.id, candidate.position::int AS number
         FROM unnest($2::text[]) WITH ORDINALITY AS candidate(id, position)
         LEFT JOIN companion_conversation AS scope ON scope.user_id = $1 AND scope.character_id = candidate.id
         WHERE candidate.position = 1 OR scope.user_id IS NOT NULL
         ORDER BY candidate.position`,
    [userId, keys],
    queryOptions(signal),
  )
  return conversationRooms.parse({limit, rooms: rows})
}

export const createPostgresConversationStore = (url: string) => {
  const sql = neon(url)
  return {
    commitSummary: (userId: string, summary: CompanionSummaryCommit, signal: AbortSignal) =>
      commitSummary(sql, userId, summary, signal),
    async open(userId: string, characterId: string, signal: AbortSignal) {
      const snapshot = z
        .object({
          context: z.array(conversationTurn),
          generation: z.string(),
          page: z.array(conversationTurn),
          summary: z.string().nullable(),
          through: z.string().nullable(),
        })
        .parse(
          (
            await sql.query(
              `WITH scope AS (
           SELECT generation, compacted_through, summary FROM companion_conversation
           WHERE user_id = $1 AND character_id = $2
         ), page AS (
           SELECT ${turnFields}, id AS seq FROM companion_conversation_turn
           WHERE user_id = $1 AND character_id = $2 ORDER BY seq DESC LIMIT $3
         ), context AS (
           SELECT ${turnFields}, id AS seq FROM companion_conversation_turn
           WHERE user_id = $1 AND character_id = $2
             AND id > coalesce((SELECT compacted_through FROM scope), 0)
           ORDER BY seq DESC LIMIT $4
         ) SELECT
           coalesce((SELECT generation::text FROM scope), $5) AS generation,
           (SELECT compacted_through::text FROM scope) AS through,
           (SELECT summary FROM scope) AS summary,
           coalesce((SELECT jsonb_agg(to_jsonb(page) - 'seq' ORDER BY seq DESC) FROM page), '[]') AS page,
           coalesce((SELECT jsonb_agg(to_jsonb(context) - 'seq' ORDER BY seq DESC) FROM context), '[]') AS context`,
              [
                userId,
                characterId,
                CONVERSATION_PAGE_SIZE + 1,
                MAXIMUM_CONTEXT_TURNS + 1,
                EMPTY_CONVERSATION_GENERATION,
              ],
              queryOptions(signal),
            )
          )[0],
        )
      const context = boundedContext(snapshot.context).reverse()
      const oldest = context[0]?.id
      const compactionPrefix =
        oldest !== undefined && context.length < snapshot.context.length
          ? await earlierCompactionPrefix(
              sql,
              {...snapshot, before: oldest, characterId, userId},
              signal,
            )
          : undefined
      return savedConversation.parse({
        ...pageFromRows(snapshot.page),
        compactionPrefix,
        context,
        generation: snapshot.generation,
        summary: snapshot.summary,
        through: snapshot.through,
      })
    },
    async page(
      userId: string,
      characterId: string,
      cursor: {readonly before: string; readonly generation: string},
      signal: AbortSignal,
    ) {
      const rows = z.object({current: z.boolean(), page: z.array(conversationTurn)}).parse(
        (
          await sql.query(
            `WITH scope AS (
             SELECT 1 FROM companion_conversation
             WHERE user_id = $1 AND character_id = $2 AND generation = $3::uuid
           ), page AS (
             SELECT ${turnFields}, id AS seq FROM companion_conversation_turn
             WHERE user_id = $1 AND character_id = $2 AND id < $4::bigint
               AND EXISTS (SELECT 1 FROM scope)
             ORDER BY seq DESC LIMIT $5
           ) SELECT EXISTS (SELECT 1 FROM scope) AS current,
             coalesce((SELECT jsonb_agg(to_jsonb(page) - 'seq' ORDER BY seq DESC) FROM page), '[]') AS page`,
            [userId, characterId, cursor.generation, cursor.before, CONVERSATION_PAGE_SIZE + 1],
            queryOptions(signal),
          )
        )[0],
      )
      return rows.current ? conversationPage.parse(pageFromRows(rows.page)) : null
    },
    async reset(userId: string, characterId: string, generation: string, signal: AbortSignal) {
      const rows = idResult.parse(
        await sql.query(
          `SELECT companion_reset_conversation($1, $2, $3::uuid, $4::uuid)::text AS id
           WHERE ${registeredConversation}`,
          [userId, characterId, generation, globalThis.crypto.randomUUID()],
          queryOptions(signal),
        ),
      )
      return rows[0]?.id ?? null
    },
    rooms: (userId: string, characterId: string, create: number | undefined, signal: AbortSignal) =>
      accessRooms(sql, userId, {characterId, create}, signal),
    async write(userId: string, operation: ConversationWrite, signal: AbortSignal) {
      const {characterId, generation} = operation
      if (operation.operation === 'append') {
        const {answer, input, source} = operation.turn
        const rows = idResult.parse(
          await sql.query(
            `SELECT companion_append_turn($1, $2, $3::uuid, $4::bigint, $5::uuid, $6, $7::jsonb)::text AS id
             WHERE ${registeredConversation}`,
            [
              userId,
              characterId,
              generation,
              operation.after,
              source.id,
              input,
              JSON.stringify(answer),
            ],
            queryOptions(signal),
          ),
        )
        return rows[0]?.id ?? null
      }
      const rows = idResult.parse(
        await sql.query(
          `WITH updated AS (
          UPDATE companion_conversation AS conversation SET compacted_through = $5::bigint, summary = $6
         WHERE user_id = $1 AND character_id = $2 AND generation = $3::uuid
           AND compacted_through IS NOT DISTINCT FROM $4::bigint
           AND $5::bigint > coalesce(compacted_through, 0)
           AND EXISTS (
             SELECT 1 FROM companion_conversation_turn AS turn
             WHERE turn.user_id = $1 AND turn.character_id = $2 AND turn.id = $5::bigint
           ) RETURNING compacted_through
         ) SELECT compacted_through::text AS id FROM updated
         UNION ALL SELECT compacted_through::text AS id FROM companion_conversation
           WHERE user_id = $1 AND character_id = $2 AND generation = $3::uuid
             AND compacted_through = $5::bigint AND summary = $6
             AND NOT EXISTS (SELECT 1 FROM updated)`,
          [userId, characterId, generation, operation.from, operation.through, operation.summary],
          queryOptions(signal),
        ),
      )
      return rows[0]?.id ?? null
    },
  }
}
