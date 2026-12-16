import {
  conversationCharacter,
  conversationGeneration,
  conversationTurnId,
  conversationWrite,
} from '../../companion/conversation-archive.js'
import {COMPANION_CHAT_MAXIMUM_BYTES} from '../../companion/chat-limits.js'
import {
  createRoomInput,
  FREE_CONVERSATION_ROOM_LIMIT,
  roomCharacter,
} from '../../companion/conversation-rooms.js'
import {requireAccount} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import type {CompanionOptions} from './types.js'

const invalid = () => json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
const changed = () => json({error: 'conversation_changed'}, HTTP.CONFLICT)

export const handleAccountConversation = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {conversationStore: store} = options
  if (store === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const {signal} = request
  if (request.method === 'POST') {
    const body = await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES)
    const room = createRoomInput.safeParse(body)
    if (room.success) {
      if (room.data.number > FREE_CONVERSATION_ROOM_LIMIT) {
        return json({error: 'room_limit'}, HTTP.CONFLICT)
      }
      return json(await store.rooms(account.id, room.data.characterId, room.data.number, signal))
    }
    const operation = conversationWrite.safeParse(body)
    if (!operation.success) {
      return invalid()
    }
    const id = await store.write(account.id, operation.data, signal)
    return id === null ? changed() : json({id})
  }
  const {searchParams} = new URL(request.url)
  if (request.method === 'GET' && searchParams.get('rooms') === 'true') {
    const character = roomCharacter.safeParse(searchParams.get('character'))
    return character.success
      ? json(await store.rooms(account.id, character.data, undefined, signal))
      : invalid()
  }
  const character = conversationCharacter.safeParse(searchParams.get('character'))
  if (!character.success) {
    return invalid()
  }
  const before = searchParams.get('before')
  if (request.method === 'GET' && before === null) {
    return json(await store.open(account.id, character.data, signal))
  }
  const generation = conversationGeneration.safeParse(searchParams.get('generation'))
  if (!generation.success) {
    return invalid()
  }
  if (request.method === 'DELETE') {
    const replacement = await store.reset(account.id, character.data, generation.data, signal)
    return replacement === null ? changed() : json({generation: replacement})
  }
  const cursor = conversationTurnId.safeParse(before)
  if (!cursor.success) {
    return invalid()
  }
  const result = await store.page(
    account.id,
    character.data,
    {before: cursor.data, generation: generation.data},
    signal,
  )
  return result === null ? changed() : json(result)
}
