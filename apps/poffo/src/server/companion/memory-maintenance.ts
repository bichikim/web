import {createHash, timingSafeEqual} from 'node:crypto'
import {HTTP, json} from './http.js'
import {indexMemories} from './memory-embeddings.js'
import {readProviderKey} from './model-environment.js'
import type {CompanionOptions} from './types.js'

const digest = (value: string) => createHash('sha256').update(value).digest()

export const maintainMemory = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const secret = options.env.CRON_SECRET?.trim()
  const authorization = request.headers.get('authorization')
  if (
    !secret ||
    authorization === null ||
    !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))
  ) {
    return json({error: 'unauthorized'}, HTTP.UNAUTHORIZED)
  }
  const {env, memoryStore} = options
  if (memoryStore === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  await memoryStore.applyPending(undefined, request.signal)
  await memoryStore.reconcile(request.signal)
  const key = readProviderKey(env, 'openai')
  if (key) {
    const pending = await memoryStore.pending(request.signal)
    await indexMemories(memoryStore, pending, {fetch: options.fetch, key}, request.signal)
  }
  return json({status: 'ok'})
}
