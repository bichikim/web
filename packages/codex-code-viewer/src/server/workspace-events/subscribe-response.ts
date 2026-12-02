import type {createWorkspaceNotifications} from '../create-workspace-notifications'

interface EventResponse {
  readonly off: (event: 'drain', listener: () => void) => void
  readonly on: (event: 'drain', listener: () => void) => void
  readonly once: (event: 'close', listener: () => void) => void
  readonly writableEnded: boolean
  readonly write: (chunk: string) => boolean
}

/** Streams workspace revisions to one response and owns its notification subscription. */
export const subscribeResponse = (
  notifications: Pick<
    ReturnType<typeof createWorkspaceNotifications>,
    'subscribe' | 'update' | 'watch'
  >,
  session: string,
  response: EventResponse,
  since: number | null,
): void => {
  let cursor = since
  let blocked = false
  let pending: number | undefined
  const flush = (): void => {
    if (blocked || pending === undefined || response.writableEnded) {
      return
    }
    const revision = pending
    pending = undefined
    if (cursor === null) {
      blocked = !response.write(`data: ${revision}\n\n`)
    } else {
      const update = notifications.update(session, cursor)
      cursor = update.revision
      blocked = !response.write(`id: ${cursor}\ndata: ${JSON.stringify(update)}\n\n`)
    }
  }
  const send = (revision: number): void => {
    pending = revision
    flush()
  }
  const resume = (): void => {
    blocked = false
    flush()
  }
  const initial = notifications.watch(session)
  const stop = notifications.subscribe(session, send)
  response.on('drain', resume)
  response.once('close', () => {
    response.off('drain', resume)
    stop()
  })
  send(initial)
}
