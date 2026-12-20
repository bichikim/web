import {onCleanup, onMount, type Resource, type ResourceActions} from 'solid-js'
import type {CalendarConnection} from '../../features/calendar'

type Connections = readonly CalendarConnection[]

/** Rechecks the calendar after external consent without treating the browser handoff as completion. */
export const useConsentRefresh = (options: {
  readonly connections: Resource<Connections>
  readonly isAuthenticated: () => boolean
  readonly onChange: () => void
  readonly refetch: ResourceActions<Connections | undefined>['refetch']
}) => {
  let awaitingConsent = false
  const refresh = async () => {
    const {connections} = options
    if (
      !awaitingConsent ||
      document.visibilityState === 'hidden' ||
      !options.isAuthenticated() ||
      connections.loading
    ) {
      return
    }
    try {
      const previous = connections.error === undefined ? (connections.latest ?? []) : []
      const next = await options.refetch()
      if (
        awaitingConsent &&
        next !== undefined &&
        next !== null &&
        (next.length !== previous.length ||
          next.some((connection) => !previous.some(({id}) => id === connection.id)))
      ) {
        awaitingConsent = false
        options.onChange()
      }
    } catch (error: unknown) {
      console.error('Failed to refresh calendar connections', error)
    }
  }

  onMount(() => {
    document.addEventListener('visibilitychange', refresh)
    globalThis.addEventListener('focus', refresh)
    onCleanup(() => {
      awaitingConsent = false
      document.removeEventListener('visibilitychange', refresh)
      globalThis.removeEventListener('focus', refresh)
    })
  })

  return {
    begin: () => {
      awaitingConsent = true
    },
    cancel: () => {
      awaitingConsent = false
    },
    refresh,
  }
}
