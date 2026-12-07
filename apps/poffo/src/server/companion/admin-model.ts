import {z} from 'zod'
import {modelPriority, modelProvider} from '../../companion/model-settings.js'
import {requireAdmin} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {readEnvironmentPriority, readProviderKey, readProviderModel} from './model-environment.js'
import type {CompanionOptions} from './types.js'

const MAXIMUM_SETTINGS_BYTES = 4096
const modelUpdate = z.strictObject({priority: modelPriority.min(1).nullable()})

export const handleAdminModel = async (request: Request, options: CompanionOptions) => {
  const {env, modelStore} = options
  const account = await requireAdmin(request, options)
  if (account instanceof Response) {
    return account
  }
  if (modelStore === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const providers = modelProvider.options
    .filter((id) => Boolean(readProviderKey(env, id)))
    .map((id) => ({defaultModel: readProviderModel(env, id), id}))
  const priority =
    request.method === 'GET'
      ? await modelStore.read(request.signal)
      : await savePriority(request, options, modelStore)
  if (priority instanceof Response) {
    return priority
  }
  return json({
    email: account.email,
    priority: priority ?? readEnvironmentPriority(env),
    providers,
    source: priority === null ? 'environment' : 'saved',
  })
}

const savePriority = async (
  request: Request,
  {env}: CompanionOptions,
  modelStore: NonNullable<CompanionOptions['modelStore']>,
) => {
  const input = modelUpdate.safeParse(await readJson(request, MAXIMUM_SETTINGS_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {priority} = input.data
  if (priority?.some(({provider}) => !readProviderKey(env, provider))) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  await modelStore.save(priority, request.signal)
  return priority
}
