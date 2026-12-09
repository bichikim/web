import {handleAdminModel} from './admin-model.js'
import {handleAdminUsage} from './admin-usage.js'
import {requestCode, requireAccount, signIn, signOut} from './auth.js'
import {reply} from './chat.js'
import {HTTP, json} from './http.js'
import {handleAccountMemories} from './account-memories.js'
import {maintainMemory} from './memory-maintenance.js'
import type {CompanionOptions} from './types.js'

const changesState = (method: string) => method === 'POST' || method === 'DELETE'

export const handleCompanionRequest = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const {origin, pathname} = new URL(request.url)
  if (changesState(request.method) && request.headers.get('Origin') !== origin) {
    return json({error: 'origin'}, HTTP.FORBIDDEN)
  }
  try {
    switch (`${request.method} ${pathname}`) {
      case 'GET /api/health':
        return json({status: 'ok'})
      case 'GET /api/v1/account': {
        const account = await requireAccount(request, options)
        return account instanceof Response
          ? account
          : json({authenticated: true, email: account.email})
      }
      case 'GET /api/v1/account/memories':
      case 'DELETE /api/v1/account/memories':
        return await handleAccountMemories(request, options)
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
