import {createEffect, createResource} from 'solid-js'
import {useAuth} from '../../features/auth/AuthProvider'
import {completeTossCalendarAuthorization} from '../../features/calendar/client'
import type {CalendarProviderId} from '../../features/calendar/types'
import {AccountPage} from './AccountPage'

interface TossCalendarCompletionProps {
  readonly handoff: string
  readonly onConnected: (provider: CalendarProviderId) => void
}

export const TossCalendarCompletion = (props: TossCalendarCompletionProps) => {
  const authentication = useAuth()
  const [completion] = createResource(
    () => authentication.session()?.provider === 'toss' && props.handoff,
    completeTossCalendarAuthorization,
  )

  createEffect(() => {
    if (completion.state === 'ready') {
      props.onConnected(completion())
    }
  })

  return (
    <AccountPage
      calendarConnectionFailed={
        completion.state === 'errored' || authentication.state().kind === 'unavailable'
      }
      calendarConnectionPending={completion.loading || authentication.state().kind === 'checking'}
    />
  )
}
