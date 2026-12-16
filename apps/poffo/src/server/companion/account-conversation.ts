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
const archiveFull = (cause: unknown): Response => {
  if (cause instanceof Error && 'code' in cause && cause.code === 'PF001') {
    return json({error: 'archive_full'}, HTTP.CONFLICT)
  }
  throw cause
}

export const handleAccountConversation = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {conversationStore: store} = options
  if (store === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  if (request.method === 'POST') {
    return writeConversation(request, store, account.id).catch(archiveFull)
  }
  return readOrReset(request, store, account.id).catch(archiveFull)
}

const writeConversation = async (
  request: Request,
  store: NonNullable<CompanionOptions['conversationStore']>,
  accountId: string,
) => {
  const {signal} = request
  const body = await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES)
  const room = createRoomInput.safeParse(body)
  if (room.success) {
    if (room.data.number > FREE_CONVERSATION_ROOM_LIMIT) {
      return json({error: 'room_limit'}, HTTP.CONFLICT)
    }
    return json(await store.rooms(accountId, room.data.characterId, room.data.number, signal))
  }
  const operation = conversationWrite.safeParse(body)
  if (!operation.success) {
    return invalid()
  }
  const id = await store.write(accountId, operation.data, signal)
  return id === null ? changed() : json({id})
}

const readOrReset = async (
  request: Request,
  store: NonNullable<CompanionOptions['conversationStore']>,
  accountId: string,
) => {
  const {signal} = request
  const {searchParams} = new URL(request.url)
  if (request.method === 'GET' && searchParams.get('rooms') === 'true') {
    const character = roomCharacter.safeParse(searchParams.get('character'))
    return character.success
      ? json(await store.rooms(accountId, character.data, undefined, signal))
      : invalid()
  }
  const character = conversationCharacter.safeParse(searchParams.get('character'))
  if (!character.success) {
    return invalid()
  }
  const before = searchParams.get('before')
  if (request.method === 'GET' && before === null) {
    return json(await store.open(accountId, character.data, signal))
  }
  const generation = conversationGeneration.safeParse(searchParams.get('generation'))
  if (!generation.success) {
    return invalid()
  }
  if (request.method === 'DELETE') {
    const replacement = await store.reset(accountId, character.data, generation.data, signal)
    return replacement === null ? changed() : json({generation: replacement})
  }
  const cursor = conversationTurnId.safeParse(before)
  if (!cursor.success) {
    return invalid()
  }
  const result = await store.page(
    accountId,
    character.data,
    {before: cursor.data, generation: generation.data},
    signal,
  )
  return result === null ? changed() : json(result)
}
