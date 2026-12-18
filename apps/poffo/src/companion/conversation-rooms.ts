import {z} from 'zod'
import {conversationCharacter} from './conversation-archive.js'

export const CONVERSATION_ROOM_PREFIX = 'room:'
export const FREE_CONVERSATION_ROOM_LIMIT = 2
export const roomCharacter = conversationCharacter.refine(
  (id) => !id.startsWith(CONVERSATION_ROOM_PREFIX),
)
export const createRoomInput = z.object({
  characterId: roomCharacter,
  number: z.number().int().min(2),
  operation: z.literal('create-room'),
})

export const conversationRooms = z.object({
  limit: z.number().int().positive(),
  rooms: z
    .array(z.object({id: conversationCharacter, number: z.number().int().positive()}))
    .nonempty(),
})

export type ConversationRooms = z.infer<typeof conversationRooms>
