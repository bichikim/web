import {DEFAULT_CLOUD_COMPACTION} from '../../companion/compaction-policy.js'
import {adminModelUpdate, modelProvider} from '../../companion/model-settings.js'
import {requireAdmin} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {readEnvironmentPriority, readProviderKey, readProviderModel} from './model-environment.js'
import type {CompanionOptions} from './types.js'

const MAXIMUM_SETTINGS_BYTES = 4096

export const handleAdminModel = async (request: Request, options: CompanionOptions) => {
  const {env, modelStore} = options
  const account = await requireAdmin(request, options)
  if (account instanceof Response) {
    return account
  }
  if (modelStore === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  if (request.method === 'POST') {
    const error = await saveModelSetting(request, options, modelStore)
    if (error !== undefined) {
      return error
    }
  }
  const {compaction, priority} = await modelStore.read(request.signal)
  const providers = modelProvider.options
    .filter((id) => Boolean(readProviderKey(env, id)))
    .map((id) => ({defaultModel: readProviderModel(env, id), id}))
  return json({
    compaction: compaction ?? DEFAULT_CLOUD_COMPACTION,
    email: account.email,
    priority: priority ?? readEnvironmentPriority(env),
    providers,
    source: priority === null ? 'environment' : 'saved',
  })
}

const saveModelSetting = async (
  request: Request,
  {env}: CompanionOptions,
  modelStore: NonNullable<CompanionOptions['modelStore']>,
) => {
  const input = adminModelUpdate.safeParse(await readJson(request, MAXIMUM_SETTINGS_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  if ('compaction' in input.data) {
    await modelStore.saveCompaction(input.data.compaction, request.signal)
    return undefined
  }
  const {priority} = input.data
  if (priority?.some(({provider}) => !readProviderKey(env, provider))) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  await modelStore.save(priority, request.signal)
  return undefined
}
