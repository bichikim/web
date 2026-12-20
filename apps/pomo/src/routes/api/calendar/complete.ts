import type {APIEvent} from '@solidjs/start/server'
import {z} from 'zod'
import {resolveUserRequestOrUnavailable} from 'src/server/auth/resolve-user-request-or-unavailable'
import {getCalendarService} from 'src/server/calendar/runtime'
import {readTossCalendarHandoff} from 'src/server/calendar/toss-handoff'
import {readJsonBody} from 'src/server/http/body'
import {noStoreJson} from 'src/server/http/response'

const HTTP_BAD_REQUEST = 400
const HTTP_UNAUTHORIZED = 401
const HTTP_SERVICE_UNAVAILABLE = 503
const MAXIMUM_BODY_BYTES = 4096
const handoffRequest = z.object({handoff: z.string().min(1).max(MAXIMUM_BODY_BYTES)})

export const POST = async (event: APIEvent): Promise<Response> => {
  if (!event.request.headers.has('Authorization')) {
    return noStoreJson({error: 'unauthorized'}, {status: HTTP_UNAUTHORIZED})
  }
  const resolved = await resolveUserRequestOrUnavailable(event.request, {
    logMessage: 'Failed to resolve calendar handoff user',
    unavailableError: 'calendar_connection_unavailable',
  })
  if (resolved.kind === 'unavailable') {
    return resolved.response
  }
  if (resolved.identity.userId === null) {
    return noStoreJson({error: 'unauthorized'}, {status: HTTP_UNAUTHORIZED})
  }
  const body = await readJsonBody(event, MAXIMUM_BODY_BYTES)
  if (!body.success) {
    return noStoreJson({error: 'invalid_calendar_handoff'}, {status: body.status})
  }
  const parsed = handoffRequest.safeParse(body.body)
  if (!parsed.success) {
    return noStoreJson({error: 'invalid_calendar_handoff'}, {status: HTTP_BAD_REQUEST})
  }

  try {
    const handoff = readTossCalendarHandoff(parsed.data.handoff)
    if (handoff === null) {
      return noStoreJson({error: 'invalid_calendar_handoff'}, {status: HTTP_BAD_REQUEST})
    }
    const completed = await getCalendarService().completeConnection({
      ...handoff,
      userId: resolved.identity.userId,
    })
    return completed
      ? noStoreJson({provider: handoff.provider})
      : noStoreJson({error: 'invalid_calendar_handoff'}, {status: HTTP_BAD_REQUEST})
  } catch (error: unknown) {
    console.error('Failed to complete Toss calendar authorization', error)
    return noStoreJson(
      {error: 'calendar_connection_unavailable'},
      {status: HTTP_SERVICE_UNAVAILABLE},
    )
  }
}
