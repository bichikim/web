import type {APIEvent} from '@solidjs/start/server'

import {isCalendarProviderId} from 'src/features/calendar'
import {isPrivateTossOrigin, tossDeploymentIdSchema} from 'src/features/calendar/toss-return'
import {getCalendarService} from 'src/server/calendar/runtime'
import type {TossCalendarTarget} from 'src/server/calendar/oauth-state'
import {noStoreJson} from 'src/server/http/response'
import {resolveUserRequestOrUnavailable} from 'src/server/auth/resolve-user-request-or-unavailable'

const HTTP_BAD_REQUEST = 400
const HTTP_UNAUTHORIZED = 401
const HTTP_SERVICE_UNAVAILABLE = 503

const readTossTarget = (request: Request): TossCalendarTarget | null | undefined => {
  if (!request.headers.has('Authorization')) {
    return undefined
  }
  if (!isPrivateTossOrigin(request.headers.get('Origin') ?? '')) {
    return {kind: 'toss'}
  }
  const id = tossDeploymentIdSchema.safeParse(new URL(request.url).searchParams.get('deploymentId'))
  return id.success ? {deploymentId: id.data, kind: 'toss-private'} : null
}

export const POST = async (event: APIEvent): Promise<Response> => {
  if (!isCalendarProviderId(event.params.provider)) {
    return noStoreJson({error: 'unsupported_calendar_provider'}, {status: HTTP_BAD_REQUEST})
  }

  const resolved = await resolveUserRequestOrUnavailable(event.request, {
    logMessage: 'Failed to resolve calendar user',
    unavailableError: 'calendar_connection_unavailable',
  })
  if (resolved.kind === 'unavailable') {
    return resolved.response
  }
  const {identity} = resolved

  if (identity.userId === null) {
    return noStoreJson(
      {error: 'unauthorized'},
      {cookies: identity.cookies, status: HTTP_UNAUTHORIZED},
    )
  }

  const tossTarget = readTossTarget(event.request)
  if (tossTarget === null) {
    return noStoreJson({error: 'invalid_toss_deployment'}, {status: HTTP_BAD_REQUEST})
  }

  try {
    const {provider} = event.params
    const redirectUri = new URL(`/api/calendar/callback/${provider}`, event.request.url).href
    const authorizationUrl = await getCalendarService().beginConnection({
      provider,
      redirectUri,
      ...(tossTarget === undefined ? {} : {tossTarget}),
      userId: identity.userId,
    })
    return noStoreJson({authorizationUrl}, {cookies: identity.cookies})
  } catch (error: unknown) {
    console.error('Failed to start calendar authorization', error)
    return noStoreJson(
      {error: 'calendar_connection_unavailable'},
      {cookies: identity.cookies, status: HTTP_SERVICE_UNAVAILABLE},
    )
  }
}
