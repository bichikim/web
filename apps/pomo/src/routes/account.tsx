import {useSearchParams} from '@solidjs/router'
import {Show} from 'solid-js'

import {AccountPage} from '../components/account-page/AccountPage'
import {TossCalendarCompletion} from '../components/account-page/TossCalendarCompletion'
import {isCalendarProviderId} from '../features/calendar'
import {readTossReturnHandoff} from '../features/calendar/toss-return'

const AccountRoute = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const provider = () => {
    const currentProvider = searchParams.provider

    return searchParams.calendar === 'connected' &&
      typeof currentProvider === 'string' &&
      isCalendarProviderId(currentProvider)
      ? currentProvider
      : undefined
  }
  const handoff = () => {
    if (import.meta.env.VITE_POMO_IS_APPS_IN_TOSS !== 'true') {
      return undefined
    }
    return typeof searchParams.calendarHandoff === 'string'
      ? searchParams.calendarHandoff
      : readTossReturnHandoff(searchParams.queryParams)
  }

  return (
    <Show
      keyed
      when={handoff()}
      fallback={
        <AccountPage
          calendarConnectionFailed={searchParams.calendar === 'failed'}
          connectedCalendarProvider={provider()}
        />
      }
    >
      {(ticket) => (
        <TossCalendarCompletion
          handoff={ticket}
          onConnected={(connected) =>
            setSearchParams(
              {
                calendar: 'connected',
                calendarHandoff: undefined,
                provider: connected,
                queryParams: undefined,
              },
              {replace: true},
            )
          }
        />
      )}
    </Show>
  )
}

export default AccountRoute
