import {For, Show} from 'solid-js'
import * as m from '@paraglide/message'
import {type CalendarConnection} from '../../features/calendar'
import {PButton} from '../p-button/PButton'

interface CalendarProviderActionsProps {
  readonly connections: ReadonlyArray<CalendarConnection>
  readonly confirmingId: string | null
  readonly onConnect: (provider: CalendarConnection['provider']) => void
  readonly onDisconnect: (connection: CalendarConnection) => void
  readonly pending: boolean
}

export const CalendarProviderActions = (props: CalendarProviderActionsProps) => {
  return (
    <Show
      when={props.connections.length > 0}
      fallback={
        <PButton
          bordered
          transparent
          class="w-full"
          disabled={props.pending}
          onPress={() => props.onConnect('google')}
          tone="secondary"
        >
          {m.calendar_connect_google()}
        </PButton>
      }
    >
      <For each={props.connections}>
        {(connection) => (
          <div class="grid gap-1.5">
            <PButton
              bordered
              transparent
              accessibleLabel={m.calendar_disconnect({account: connection.accountLabel})}
              class="w-full"
              disabled={props.pending}
              onPress={() => props.onDisconnect(connection)}
              tone={props.confirmingId === connection.id ? 'danger' : 'secondary'}
            >
              <span class="grid gap-1 text-center leading-tight">
                <span>
                  {props.confirmingId === connection.id
                    ? m.calendar_disconnect_confirm()
                    : m.calendar_disconnect_provider({
                        provider: 'Google Calendar',
                      })}
                </span>
                <span class="break-all text-sm leading-5 font-500 text-muted-foreground">
                  {connection.accountLabel}
                </span>
              </span>
            </PButton>
          </div>
        )}
      </For>
    </Show>
  )
}
