import {handleAdminModel} from './admin-model.js'
import {handleAdminUsage} from './admin-usage.js'
import {requestCode, requireAccount, signIn, signOut} from './auth.js'
import {reply} from './chat.js'
import {HTTP, json} from './http.js'
import {handleAccountMemories} from './account-memories.js'
import {handleAccountConversation} from './account-conversation.js'
import {maintainMemory} from './memory-maintenance.js'
import {synthesizeVoice} from './voice.js'
import {replayVoice} from './replay-voice.js'
import {handleAdminVoiceCatalog, handleVoiceCatalog} from './voice-catalog.js'
import {drainOtpDelivery, handleAdminOtpDelivery} from './otp-delivery.js'
import type {CompanionOptions} from './types.js'

const changesState = (method: string) => method === 'POST' || method === 'DELETE'
const delegatedRoutes = new Map([
  ['GET /api/v1/account/conversation', handleAccountConversation],
  ['POST /api/v1/account/conversation', handleAccountConversation],
  ['DELETE /api/v1/account/conversation', handleAccountConversation],
  ['GET /api/v1/account/memories', handleAccountMemories],
  ['DELETE /api/v1/account/memories', handleAccountMemories],
  ['GET /api/v1/admin/voice-catalog', handleAdminVoiceCatalog],
  ['POST /api/v1/admin/voice-catalog', handleAdminVoiceCatalog],
  ['GET /api/v1/admin/otp-delivery', handleAdminOtpDelivery],
  ['GET /api/v1/internal/otp-delivery', drainOtpDelivery],
  ['GET /api/v1/voice', handleVoiceCatalog],
  ['POST /api/v1/voice', synthesizeVoice],
  ['POST /api/v1/voice/replay', replayVoice],
])

const readAccount = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const quota = await options.quotaStore?.read(account.id, request.signal).catch(() => undefined)
  const limit = quota?.override ?? quota?.defaultLimit
  const po =
    quota === undefined || limit === undefined
      ? undefined
      : {remaining: limit === 'unlimited' ? null : Math.max(0, limit - quota.used)}
  return json({authenticated: true, email: account.email, po})
}

export const handleCompanionRequest = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const {origin, pathname} = new URL(request.url)
  if (changesState(request.method) && request.headers.get('Origin') !== origin) {
    return json({error: 'origin'}, HTTP.FORBIDDEN)
  }
  try {
    const route = `${request.method} ${pathname}`
    const handler = delegatedRoutes.get(route)
    if (handler !== undefined) {
      return await handler(request, options)
    }
    switch (route) {
      case 'GET /api/health':
        return json({status: 'ok'})
      case 'GET /api/v1/account':
        return await readAccount(request, options)
      case 'POST /api/v1/auth/code':
        return await requestCode(request, options)
      case 'POST /api/v1/auth/sign-in':
        return await signIn(request, options)
      case 'POST /api/v1/auth/sign-out':
        return await signOut(request, options)
      case 'GET /api/v1/admin/model':
      case 'POST /api/v1/admin/model':
        return await handleAdminModel(request, options)
      case 'GET /api/v1/admin/usage':
      case 'POST /api/v1/admin/usage':
        return await handleAdminUsage(request, options)
      case 'POST /api/v1/chat':
        return await reply(request, options)
      case 'GET /api/v1/internal/memory-maintenance':
        return await maintainMemory(request, options)
      default:
        return json({error: 'not_found'}, HTTP.NOT_FOUND)
    }
  } catch (cause: unknown) {
    const route = pathname.startsWith('/api/v1/auth/') ? 'auth' : pathname
    console.warn('companion_request_failed', {
      route,
      type: cause instanceof Error ? cause.name : 'unknown',
    })
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
}
