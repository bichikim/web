import {z} from 'zod'
import {
  COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
} from './chat-limits.js'
import {MAXIMUM_SUMMARY_LENGTH} from './conversation-context.js'
import {memorySource} from './memory.js'

export const EMPTY_CONVERSATION_GENERATION = '00000000-0000-4000-8000-000000000000'
export const CONVERSATION_PAGE_SIZE = 24
export const MAXIMUM_CONTEXT_TURNS = 120
export const MAXIMUM_CONTEXT_MESSAGES = MAXIMUM_CONTEXT_TURNS * 2 + 1

const MAXIMUM_TURN_ID = 9_223_372_036_854_775_807n
const MAXIMUM_CHARACTER_ID_LENGTH = 128
const MAXIMUM_NARRATION_SEGMENTS = 64
export const conversationTurnId = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/u)
  .refine((value) => /^[1-9][0-9]{0,18}$/u.test(value) && BigInt(value) <= MAXIMUM_TURN_ID)
export const conversationCharacter = z.string().min(1).max(MAXIMUM_CHARACTER_ID_LENGTH)
export const conversationGeneration = z.uuid()

const text = z.string().min(1).max(COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH)
const summarized = z.string().trim().min(1).max(MAXIMUM_SUMMARY_LENGTH)
const answer = z
  .object({
    segments: z
      .array(z.object({emotion: z.string().max(MAXIMUM_CHARACTER_ID_LENGTH).nullable(), text}))
      .max(MAXIMUM_NARRATION_SEGMENTS)
      .optional(),
    text: z.string().min(1).max(COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH),
    voiceClipId: z.uuid().optional(),
  })
  .refine(
    ({segments}) =>
      (segments?.reduce((length, segment) => length + segment.text.length, 0) ?? 0) <=
      COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH,
  )

export const conversationTurn = z.object({
  answer,
  id: conversationTurnId,
  input: text,
  source: memorySource,
})
export const conversationPage = z.object({
  nextCursor: conversationTurnId.nullable(),
  turns: z.array(conversationTurn).max(CONVERSATION_PAGE_SIZE),
})
export const savedConversation = conversationPage.extend({
  compactionPrefix: z.array(conversationTurn).max(MAXIMUM_CONTEXT_TURNS).optional(),
  context: z.array(conversationTurn).max(MAXIMUM_CONTEXT_TURNS),
  generation: conversationGeneration,
  summary: summarized.nullable(),
  through: conversationTurnId.nullable(),
})

export const conversationOutbox = z.object({
  generation: conversationGeneration,
  pending: z.array(
    z.object({
      answer: z.object({
        segments: z.array(z.object({emotion: z.string().nullable(), text: z.string()})).optional(),
        text: z.string(),
        voiceClipId: z.uuid().optional(),
      }),
      input: z.string(),
      source: memorySource,
    }),
  ),
  resetPending: z.boolean(),
})

export const conversationWrite = z.discriminatedUnion('operation', [
  z.object({
    after: conversationTurnId.nullable(),
    characterId: conversationCharacter,
    generation: conversationGeneration,
    operation: z.literal('append'),
    turn: conversationTurn.omit({id: true}),
  }),
  z.object({
    characterId: conversationCharacter,
    from: conversationTurnId.nullable(),
    generation: conversationGeneration,
    operation: z.literal('compact'),
    summary: summarized,
    through: conversationTurnId,
  }),
])
