import type {APIEvent} from '@solidjs/start/server'

import {type CalendarProviderId, isCalendarProviderId} from 'src/features/calendar'
import {getCalendarService} from 'src/server/calendar/runtime'
import {readTossCalendarStateTarget} from 'src/server/calendar/oauth-state'
import {createTossCalendarHandoffResponse} from 'src/server/calendar/toss-handoff'
import {noStoreText} from 'src/server/http/response'
import {appendSetCookies} from 'src/server/http/append-set-cookies'
import {resolveUserRequestOrUnavailable} from 'src/server/auth/resolve-user-request-or-unavailable'

const HTTP_BAD_REQUEST = 400

const redirectToAccount = (
  requestUrl: string,
  outcome: string,
  provider?: CalendarProviderId,
  cookies: readonly string[] = [],
) => {
  const url = new URL('/account', requestUrl)
  url.searchParams.set('calendar', outcome)
  if (provider !== undefined) {
    url.searchParams.set('provider', provider)
  }
  const headers = new Headers({
    'Cache-Control': 'no-store',
    Location: url.href,
    Pragma: 'no-cache',
    'Referrer-Policy': 'no-referrer',
  })
  appendSetCookies(headers, cookies)
  return new Response(null, {headers, status: 302})
}

export const GET = async (event: APIEvent): Promise<Response> => {
  if (!isCalendarProviderId(event.params.provider)) {
    return noStoreText('Unsupported calendar provider', {status: HTTP_BAD_REQUEST})
  }

  const url = new URL(event.request.url)
  if (url.searchParams.has('error')) {
    return redirectToAccount(event.request.url, 'cancelled')
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (code === null || state === null || code.length === 0 || state.length === 0) {
    return redirectToAccount(event.request.url, 'invalid')
  }

  const tossTarget = readTossCalendarStateTarget(state)
  if (tossTarget !== undefined) {
    try {
      return createTossCalendarHandoffResponse(tossTarget, {
        code,
        provider: event.params.provider,
        state,
      })
    } catch {
      return redirectToAccount(event.request.url, 'failed')
    }
  }

  const resolved = await resolveUserRequestOrUnavailable(event.request, {
    logMessage: 'Failed to resolve calendar callback user',
    unavailableError: 'calendar_connection_unavailable',
  })
  if (resolved.kind === 'unavailable') {
    return redirectToAccount(
      event.request.url,
      'failed',
      undefined,
      resolved.response.headers.getSetCookie(),
    )
  }
  const {userId, cookies} = resolved.identity
  if (userId === null) {
    return redirectToAccount(event.request.url, 'invalid', undefined, cookies)
  }

  try {
    const completed = await getCalendarService().completeConnection({
      code,
      provider: event.params.provider,
      state,
      userId,
    })
    return redirectToAccount(
      event.request.url,
      completed ? 'connected' : 'invalid',
      completed ? event.params.provider : undefined,
      cookies,
    )
  } catch (error: unknown) {
    console.error('Failed to complete calendar authorization', error)
    return redirectToAccount(event.request.url, 'failed', undefined, cookies)
  }
}
