import {cx} from 'class-variance-authority'
import {createResource, createSignal, createUniqueId, Show} from 'solid-js'
import * as m from '@paraglide/message'
import {
  authorizeCalendarConnection,
  type CalendarConnection,
  deleteCalendarConnection,
  listCalendarConnections,
} from '../../features/calendar'
import {useAuth} from '../../features/auth/AuthProvider'
import {CalendarProviderActions} from './ProviderActions'
import {useConsentRefresh} from './use-consent-refresh'

interface CalendarConnectionsProps {
  readonly onConnectionsChange?: () => void
}

const toggleSettingsPopover = (popover: HTMLElement | undefined) => {
  if (popover?.matches(':popover-open')) {
    popover.hidePopover()
  } else {
    popover?.showPopover()
  }
}

export const CalendarConnections = (props: CalendarConnectionsProps) => {
  const authentication = useAuth()
  const popoverId = `pomo-calendar-settings-${createUniqueId()}`
  const titleId = `${popoverId}-title`
  const popoverAnchor = `--${popoverId}`
  const [connections, {refetch}] = createResource(authentication.session, listCalendarConnections)
  const [confirmingId, setConfirmingId] = createSignal<string | null>(null)
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null)
  const [pendingAction, setPendingAction] = createSignal<string | null>(null)
  const [popoverElement, setPopoverElement] = createSignal<HTMLElement>()
  const consentRefresh = useConsentRefresh({
    connections,
    isAuthenticated: () => authentication.state().kind === 'authenticated',
    onChange: () => props.onConnectionsChange?.(),
    refetch,
  })

  const connect = async (provider: CalendarConnection['provider']) => {
    if (pendingAction() !== null) {
      return
    }
    setConfirmingId(null)
    setPendingAction(provider)
    setErrorMessage(null)
    consentRefresh.begin()
    try {
      await authorizeCalendarConnection(provider)
    } catch (error: unknown) {
      consentRefresh.cancel()
      console.error('Failed to open calendar authorization', error)
      setErrorMessage(m.calendar_connections_failed())
    } finally {
      setPendingAction(null)
    }
  }

  const disconnect = async (connection: CalendarConnection) => {
    if (pendingAction() !== null) {
      return
    }
    if (confirmingId() !== connection.id) {
      setConfirmingId(connection.id)
      return
    }

    setPendingAction(connection.id)
    setErrorMessage(null)
    try {
      await deleteCalendarConnection(connection.id)
      await refetch()
      setConfirmingId(null)
      props.onConnectionsChange?.()
    } catch (error: unknown) {
      console.error('Failed to disconnect calendar account', error)
      setErrorMessage(m.calendar_connections_failed())
    } finally {
      setPendingAction(null)
    }
  }

  const handleSettingsClick = (event: MouseEvent) => {
    event.preventDefault()
    toggleSettingsPopover(popoverElement())
  }

  const handlePopoverToggle = (event: ToggleEvent) => {
    if (event.newState === 'closed') {
      setConfirmingId(null)
      setErrorMessage(null)
    } else {
      consentRefresh.refresh()
    }
  }

  return (
    <>
      <button
        aria-controls={popoverId}
        aria-haspopup="dialog"
        aria-label={m.calendar_settings()}
        class={
          'grid size-9 place-items-center rounded-control border border-border ' +
          'bg-content-surface text-foreground outline-none hover:border-border-hover ' +
          'hover:bg-surface-interactive focus-visible:shadow-focus ' +
          '[anchor-name:var(--pomo-calendar-settings-anchor)]'
        }
        onClick={handleSettingsClick}
        popovertarget={popoverId}
        style={{'--pomo-calendar-settings-anchor': popoverAnchor}}
        type="button"
      >
        <span aria-hidden="true" class="i-tabler-settings size-5" />
      </button>

      <section
        aria-labelledby={titleId}
        class={cx(
          'fixed inset-auto m-0 mt-2 box-border w-[min(calc(100vw-2rem),22rem)]',
          'rounded-panel border border-border bg-modal-surface p-4 text-foreground shadow-panel',
          'backdrop-blur-surface [position-area:bottom_span-left]',
          '[position-anchor:var(--pomo-calendar-settings-anchor)]',
        )}
        id={popoverId}
        onToggle={handlePopoverToggle}
        popover="auto"
        ref={setPopoverElement}
        role="dialog"
        style={{'--pomo-calendar-settings-anchor': popoverAnchor}}
      >
        <h2 class="m-0 text-base font-750" id={titleId}>
          {m.calendar_settings()}
        </h2>
        <p class="mb-4 mt-1 text-sm leading-5 text-muted-foreground">
          {m.calendar_connections_description()}
        </p>

        <Show
          when={authentication.state().kind !== 'anonymous'}
          fallback={<p>{m.calendar_connections_login_required()}</p>}
        >
          <Show
            when={!connections.loading && authentication.state().kind !== 'checking'}
            fallback={<p>{m.calendar_connections_loading()}</p>}
          >
            <Show
              when={authentication.state().kind !== 'unavailable' && !connections.error}
              fallback={
                <p class="m-0 pt-3" role="alert">
                  {authentication.state().kind === 'unavailable'
                    ? m.user_error()
                    : m.calendar_connections_failed()}
                </p>
              }
            >
              <div class="grid gap-2">
                <CalendarProviderActions
                  connections={connections() ?? []}
                  confirmingId={confirmingId()}
                  onConnect={connect}
                  onDisconnect={disconnect}
                  pending={pendingAction() !== null}
                />
              </div>
            </Show>
          </Show>
          <Show when={errorMessage()}>
            {(message) => (
              <p class="m-0 pt-3" role="alert">
                {message()}
              </p>
            )}
          </Show>
        </Show>
      </section>
    </>
  )
}
