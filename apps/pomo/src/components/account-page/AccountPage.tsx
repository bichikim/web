import {Title} from '@solidjs/meta'
import {cx} from 'class-variance-authority'
import {Show} from 'solid-js'
import {PAppReturnLink} from '../p-app-return-link/PAppReturnLink'

import type {CalendarProviderId} from '../../features/calendar'
import {TossAccount} from '../user-auth/TossAccount'
import {WebAccount} from '../user-auth/WebAccount'
import {ACCOUNT_CARD_CLASSES, ACCOUNT_PAGE_CLASSES} from '../user-auth/styles'
import * as m from '@paraglide/message'

export interface AccountPageProps {
  readonly calendarConnectionFailed?: boolean
  readonly calendarConnectionPending?: boolean
  readonly connectedCalendarProvider?: CalendarProviderId
}

const CALENDAR_SUCCESS_ACTION_CLASSES = cx(
  'mt-8 flex min-h-11 items-center justify-center rounded-panel-inner px-5 font-750 no-underline',
  'bg-highlight text-background hover:opacity-90',
)

export const AccountPage = (props: AccountPageProps) => {
  const connectedProvider = () =>
    props.connectedCalendarProvider === undefined ? null : m.calendar_provider_google()

  return (
    <main
      class={cx(
        ACCOUNT_PAGE_CLASSES,
        connectedProvider() === null && 'grid-rows-[auto_1fr] gap-6 [&]:pt-5',
      )}
    >
      <Show
        when={connectedProvider()}
        fallback={
          <>
            <Title>{m.account_title()}</Title>
            <div class="flex w-full justify-end">
              <PAppReturnLink />
            </div>
            <section class={ACCOUNT_CARD_CLASSES}>
              <header class="mb-7">
                <h1 class="m-0 text-3xl font-800 tracking--0.03em">{m.account_heading()}</h1>
              </header>

              <Show when={props.calendarConnectionFailed}>
                <p class="mb-4 text-sm leading-6 text-danger" role="alert">
                  {m.calendar_connection_failed()}
                </p>
              </Show>
              <Show when={props.calendarConnectionPending}>
                <p class="mb-4 text-sm text-muted-foreground" role="status">
                  {m.calendar_connections_loading()}
                </p>
              </Show>
              {import.meta.env.VITE_POMO_IS_APPS_IN_TOSS === 'true' ? (
                <TossAccount />
              ) : (
                <WebAccount />
              )}
            </section>
          </>
        }
      >
        {(provider) => (
          <>
            <Title>{m.calendar_connection_success_title({provider: provider()})}</Title>
            <section
              aria-labelledby="calendar-connection-success-title"
              class={ACCOUNT_CARD_CLASSES}
            >
              <span
                aria-hidden="true"
                class="grid size-13 place-items-center rounded-full bg-highlight/14 text-highlight"
              >
                <span class="i-tabler-calendar-check size-7" />
              </span>
              <p class="mb-0 mt-7 text-xs font-750 tracking-[0.2em] text-highlight uppercase">
                {m.calendar_connection_success_eyebrow()}
              </p>
              <h1
                class="mb-0 mt-3 break-keep text-3xl font-800 leading-tight tracking--0.03em"
                id="calendar-connection-success-title"
              >
                {m.calendar_connection_success_title({provider: provider()})}
              </h1>
              <a class={CALENDAR_SUCCESS_ACTION_CLASSES} href="/">
                {m.app_return()}
              </a>
            </section>
          </>
        )}
      </Show>
    </main>
  )
}
