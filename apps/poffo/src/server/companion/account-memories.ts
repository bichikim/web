import {requireAccount} from './auth.js'
import {HTTP, json} from './http.js'
import type {CompanionOptions} from './types.js'

const MAXIMUM_MEMORY_ID = 9_223_372_036_854_775_807n
const validMemoryId = (id: string | null): id is string =>
  id !== null && /^[1-9][0-9]{0,18}$/u.test(id) && BigInt(id) <= MAXIMUM_MEMORY_ID

export const handleAccountMemories = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {memoryStore} = options
  if (memoryStore === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const {searchParams} = new URL(request.url)
  if (request.method === 'DELETE') {
    const id = searchParams.get('id')
    if (!validMemoryId(id)) {
      return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
    }
    await memoryStore.delete(account.id, id, request.signal)
    return json(null, HTTP.NO_CONTENT)
  }

  const before = searchParams.get('before')
  if (before !== null && !validMemoryId(before)) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {memories, nextCursor} = await memoryStore.list(account.id, before, request.signal)
  return json({memories, nextCursor})
}
