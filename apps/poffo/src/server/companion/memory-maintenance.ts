import {cronAuthorized} from './cron-authorized.js'
import {HTTP, json} from './http.js'
import {indexMemories} from './memory-embeddings.js'
import {readProviderKey} from './model-environment.js'
import type {CompanionOptions} from './types.js'

export const maintainMemory = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  if (!cronAuthorized(request, options.env.CRON_SECRET)) {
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
