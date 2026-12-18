import {EMPTY_VOICE_CATALOG, voiceCatalogUpdate} from '../../companion/voice-catalog.js'
import {requireAccount, requireAdmin} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import type {CompanionOptions} from './types.js'

const MAXIMUM_UPDATE_BYTES = 1024

export const handleVoiceCatalog = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {env, voiceCatalog} = options
  const catalog = await voiceCatalog?.read(request.signal)
  if (catalog === undefined) {
    return json(EMPTY_VOICE_CATALOG)
  }
  const voices = catalog.voices.filter(({enabled}) => enabled).map(({id, name}) => ({id, name}))
  const defaultVoiceProfileId =
    catalog.defaultVoiceProfileId ?? (env.COMPANION_FISH_REFERENCE ? null : (voices[0]?.id ?? null))
  return json({defaultVoiceProfileId, voices})
}

export const handleAdminVoiceCatalog = async (request: Request, options: CompanionOptions) => {
  const account = await requireAdmin(request, options)
  if (account instanceof Response) {
    return account
  }
  const {voiceCatalog} = options
  if (voiceCatalog === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  if (request.method === 'POST') {
    const {data} = voiceCatalogUpdate.safeParse(await readJson(request, MAXIMUM_UPDATE_BYTES))
    if (data === undefined) {
      return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
    }
    if (!(await voiceCatalog.update(data, request.signal))) {
      return json({error: 'voice_catalog_conflict'}, HTTP.CONFLICT)
    }
  }
  return json(await voiceCatalog.read(request.signal))
}
