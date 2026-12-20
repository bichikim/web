import {z} from 'zod'
import {asyncPipe} from '@winter-love/utils'

import {apiJson, apiJsonRequest} from '../api-json'
import {readStoredAppSession} from '../user-auth/app-session'
import {createCalendarPromptContext} from './prompt'
import {createCalendarQuery} from './query'
import {isPrivateTossOrigin, tossDeploymentIdSchema} from './toss-return'
import {CALENDAR_PROVIDERS, type CalendarEvent, type CalendarEventLookup} from './types'

const MAXIMUM_PROMPT_EVENTS = 40
const HTTP_NOT_FOUND = 404

export interface CalendarConnection {
  readonly accountLabel: string
  readonly id: string
  readonly provider: (typeof CALENDAR_PROVIDERS)[number]
}

export interface CalendarEvents {
  readonly truncated: boolean
  readonly connectedConnections: number
  readonly events: ReadonlyArray<CalendarEvent>
  readonly timeZone: string
  readonly unavailableConnections: number
}

type ListCalendarEventsOptions = CalendarEventLookup & {readonly timeZone?: string}

const calendarConnectionSchema: z.ZodType<CalendarConnection> = z.object({
  accountLabel: z.string(),
  id: z.string(),
  provider: z.enum(CALENDAR_PROVIDERS),
})
const calendarConnectionsSchema = z.object({connections: z.array(calendarConnectionSchema)})
const calendarAuthorizationSchema = z.object({authorizationUrl: z.url()})
const completeCalendarAuthorizationSchema = z.object({provider: z.enum(CALENDAR_PROVIDERS)})

const calendarEventSchema: z.ZodType<CalendarEvent> = z.object({
  accountLabel: z.string(),
  allDay: z.boolean(),
  calendarLabel: z.string(),
  calendarTimeZone: z.string().optional(),
  end: z.string(),
  id: z.string(),
  provider: z.enum(CALENDAR_PROVIDERS),
  start: z.string(),
  title: z.string(),
})
const calendarEventsSchema = z.object({
  connectedConnections: z.number().int().nonnegative(),
  events: z.array(calendarEventSchema),
  timeZone: z.string(),
  truncated: z.boolean(),
  unavailableConnections: z.number().int().nonnegative(),
})

interface LoadCalendarPromptContextOptions {
  readonly now?: Date
  readonly text: string
  readonly timeZone?: string
}

interface CalendarRequestOptions {
  readonly credentials?: RequestCredentials
  readonly headers?: HeadersInit
}

const createRequestOptions = async (): Promise<CalendarRequestOptions> => {
  if (import.meta.env.VITE_POMO_IS_APPS_IN_TOSS !== 'true') {
    return {credentials: 'include'}
  }

  const token = await readStoredAppSession()
  return token === null ? {} : {headers: {Authorization: `Bearer ${token}`}}
}

export const listCalendarConnections = async (): Promise<ReadonlyArray<CalendarConnection>> =>
  (
    await apiJson('calendar/connections', {
      ...(await createRequestOptions()),
      responseSchema: calendarConnectionsSchema,
    })
  ).connections

export const createCalendarAuthorization = async (
  provider: CalendarConnection['provider'],
): Promise<string> => {
  const path = `calendar/connect/${provider}`
  const authorizationPath =
    import.meta.env.VITE_POMO_IS_APPS_IN_TOSS === 'true' &&
    isPrivateTossOrigin(globalThis.location.origin)
      ? `${path}?${new URLSearchParams({
          deploymentId: tossDeploymentIdSchema.parse(
            (await import('@apps-in-toss/web-framework')).Environment.deploymentId,
          ),
        })}`
      : path
  const response = await apiJson(authorizationPath, {
    ...(await createRequestOptions()),
    method: 'POST',
    responseSchema: calendarAuthorizationSchema,
  })
  return response.authorizationUrl
}

export const completeTossCalendarAuthorization = async (
  handoff: string,
): Promise<CalendarConnection['provider']> =>
  (
    await apiJson('calendar/complete', {
      ...(await createRequestOptions()),
      body: {handoff},
      method: 'POST',
      responseSchema: completeCalendarAuthorizationSchema,
    })
  ).provider

export const deleteCalendarConnection = async (connectionId: string): Promise<void> => {
  const response = await apiJsonRequest(
    `calendar/connections/${encodeURIComponent(connectionId)}`,
    {
      ...(await createRequestOptions()),
      method: 'DELETE',
    },
  )

  if (!response.ok && response.status !== HTTP_NOT_FOUND) {
    throw new Error(`Calendar connection deletion failed with status ${response.status}`)
  }
}

export const listCalendarEvents = async (
  options: ListCalendarEventsOptions,
  signal?: AbortSignal,
): Promise<CalendarEvents> => {
  const timeZone = options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const search = new URLSearchParams({...options, timeZone})
  const requestOptions = await createRequestOptions()
  return apiJson(`calendar/events?${search}`, {
    ...requestOptions,
    recheckWebSessionOnUnauthorized: requestOptions.credentials === 'include',
    responseSchema: calendarEventsSchema,
    ...(signal === undefined ? {} : {signal}),
  })
}

/** Opens provider consent with the platform navigation API appropriate to the current build. */
export const openCalendarAuthorization = async (authorizationUrl: string): Promise<void> => {
  if (import.meta.env.VITE_POMO_IS_APPS_IN_TOSS === 'true') {
    const {openURL} = await import('@apps-in-toss/web-framework')
    await openURL(authorizationUrl)
    return
  }

  globalThis.location.assign(authorizationUrl)
}

/** Requests provider consent and hands its validated URL to the current platform's navigation API. */
export const authorizeCalendarConnection = asyncPipe(
  createCalendarAuthorization,
  openCalendarAuthorization,
)

/** Loads only the calendar range implied by the current question and returns local-model grounding. */
export const loadCalendarPromptContext = async (
  options: LoadCalendarPromptContextOptions,
): Promise<string | null> => {
  const now = options.now ?? new Date()
  const timeZone = options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const query = createCalendarQuery({
    now,
    text: options.text,
    timeZone,
  })

  if (query === null) {
    return null
  }

  if ('empty' in query) {
    if ((await listCalendarConnections()).length === 0) {
      return '연결된 캘린더가 없습니다. 일정이 없다고 답하지 말고 캘린더 연결이 필요하다고 안내하세요.'
    }

    return '요청한 남은 일정 시간대가 이미 종료되어 조회하지 않았습니다. 다음 날로 넘기지 않았습니다.'
  }

  const response = await listCalendarEvents({...query, timeZone})

  if (response.connectedConnections === 0) {
    return '연결된 캘린더가 없습니다. 일정이 없다고 답하지 말고 캘린더 연결이 필요하다고 안내하세요.'
  }

  const context = createCalendarPromptContext({
    events: response.events.slice(0, MAXIMUM_PROMPT_EVENTS),
    incomplete:
      response.truncated ||
      response.unavailableConnections > 0 ||
      response.events.length > MAXIMUM_PROMPT_EVENTS,
    timeZone: response.timeZone,
  })
  return response.unavailableConnections === 0
    ? context
    : `${context}\n일부 연결은 조회하지 못했습니다. 누락 가능성을 짧게 알리세요.`
}
