import {env} from 'src/env'

import {createGoogleCalendarProvider} from './providers/google'
import type {CalendarProvider} from './providers/types'
import {calendarRepository} from '../repositories/calendar'
import {
  type CalendarConnectionSummary,
  type CalendarService,
  createCalendarService,
} from './service'
import {createTokenVault} from './token-vault'

const requireSetting = (name: string, value: string | undefined): string => {
  if (value === undefined) {
    throw new TypeError(`${name} is not set`)
  }

  return value
}

let calendarService: CalendarService | undefined
let googleProvider: CalendarProvider | undefined

const getGoogleProvider = (): CalendarProvider => {
  googleProvider ??= createGoogleCalendarProvider({
    clientId: requireSetting('GOOGLE_CALENDAR_CLIENT_ID', env.GOOGLE_CALENDAR_CLIENT_ID),
    clientSecret: requireSetting(
      'GOOGLE_CALENDAR_CLIENT_SECRET',
      env.GOOGLE_CALENDAR_CLIENT_SECRET,
    ),
  })
  return googleProvider
}

/** Lists connection metadata without requiring provider OAuth credentials. */
export const listCalendarConnections = async (
  userId: string,
): Promise<ReadonlyArray<CalendarConnectionSummary>> =>
  (await calendarRepository.listConnections(userId)).map((connection) => ({
    accountLabel: connection.accountLabel,
    id: connection.id,
    provider: connection.provider,
  }))

/** Deletes connection metadata owned by the authenticated user. */
export const deleteCalendarConnection = (userId: string, connectionId: string): Promise<boolean> =>
  calendarRepository.deleteConnection(userId, connectionId)

/** Creates the calendar service with Google OAuth initialized on demand. */
export const getCalendarService = (): CalendarService => {
  calendarService ??= createCalendarService({
    providerFor: getGoogleProvider,
    repository: calendarRepository,
    vault: createTokenVault(
      requireSetting('POMO_CALENDAR_TOKEN_ENCRYPTION_KEY', env.POMO_CALENDAR_TOKEN_ENCRYPTION_KEY),
    ),
  })

  return calendarService
}
