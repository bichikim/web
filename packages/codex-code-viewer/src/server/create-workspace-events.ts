import {randomUUID} from 'node:crypto'
import {createServer, type ServerResponse} from 'node:http'
import type {WorkspaceScan} from './workspace-events/types'
import {sendScan} from './workspace-events/send-scan'
import {createWorkspaceNotifications} from './create-workspace-notifications'

const HTTP_OK = 200
const HTTP_NOT_FOUND = 404

interface WorkspaceEvents {
  readonly session: string
  readonly token: string
  readonly streams: Set<ServerResponse>
}

const subscribeResponse = (
  notifications: ReturnType<typeof createWorkspaceNotifications>,
  events: WorkspaceEvents,
  response: ServerResponse,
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
      const update = notifications.update(events.session, cursor)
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
  const initial = notifications.watch(events.session)
  const stop = notifications.subscribe(events.session, send)
  response.on('drain', resume)
  response.once('close', () => {
    response.off('drain', resume)
    stop()
    events.streams.delete(response)
  })
  send(initial)
}

/** Publishes workspace change signals on a session-scoped loopback event stream. */
export const createWorkspaceEvents = (
  notifications: ReturnType<typeof createWorkspaceNotifications>,
) => {
  const workspaces = new Map<string, WorkspaceEvents>()
  const paths = new Map<string, WorkspaceEvents>()
  const scans = new Map<string, WorkspaceScan>()
  const stopScan = (path: string, scan: WorkspaceScan): void => {
    scans.delete(path)
    scan.controller.abort()
    scan.response?.end()
  }
  const server = createServer((request, response) => {
    const scanPath = request.url ?? ''
    const scan = request.method === 'GET' ? scans.get(scanPath) : undefined
    if (scan !== undefined && scan.response === undefined) {
      sendScan(scan, response, () => stopScan(scanPath, scan))
      return
    }
    const [path, query] = scanPath.split('?', 2)
    const events = request.method === 'GET' ? paths.get(path) : undefined
    if (events === undefined) {
      response.writeHead(HTTP_NOT_FOUND).end()
      return
    }
    response.writeHead(HTTP_OK, {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
      'Content-Type': 'text/event-stream',
    })
    events.streams.add(response)
    const lastEvent = Number(request.headers['last-event-id'] ?? '0')
    const cursor = Number.isSafeInteger(lastEvent) && lastEvent >= 0 ? lastEvent : 0
    subscribeResponse(notifications, events, response, query === 'scoped=1' ? cursor : null)
  })
  let listening: Promise<void> | null = null
  const start = (): Promise<void> => {
    listening ??= new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        server.removeListener('error', reject)
        server.unref()
        resolve()
      })
    }).catch((error: unknown) => {
      listening = null
      throw error
    })
    return listening
  }
  const close = (session: string): void => {
    for (const [path, scan] of scans) {
      if (scan.session === session) {
        stopScan(path, scan)
      }
    }
    const events = workspaces.get(session)
    if (events !== undefined) {
      paths.delete(`/${events.token}`)
      workspaces.delete(session)
      for (const response of events.streams) {
        response.end()
      }
    }
  }
  return {
    closed: close,
    dispose: async (): Promise<void> => {
      for (const [path, scan] of scans) {
        stopScan(path, scan)
      }
      for (const session of workspaces.keys()) {
        close(session)
      }
      await listening?.catch(() => undefined)
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error === undefined) {
              resolve()
            } else {
              reject(error)
            }
          })
          server.closeAllConnections()
        })
      }
    },
    scan: async (
      session: string,
      channel: string,
      source: WorkspaceScan['source'],
    ): Promise<string> => {
      // Register before listener startup so session closure also cancels pending startup.
      for (const [path, previous] of scans) {
        if (previous.session === session && previous.channel === channel) {
          stopScan(path, previous)
        }
      }
      const path = `/scan/${randomUUID()}`
      const scan: WorkspaceScan = {channel, controller: new AbortController(), session, source}
      scans.set(path, scan)
      try {
        await start()
        scan.controller.signal.throwIfAborted()
        const address = server.address()
        if (address === null || typeof address === 'string') {
          throw new Error('Workspace listener unavailable')
        }
        return `http://127.0.0.1:${address.port}${path}`
      } catch (error) {
        stopScan(path, scan)
        throw error
      }
    },
    watch: async (session: string, scoped: boolean): Promise<string> => {
      let events = workspaces.get(session)
      if (events === undefined) {
        events = {session, streams: new Set(), token: randomUUID()}
        workspaces.set(session, events)
        paths.set(`/${events.token}`, events)
      }
      await start()
      // Session closure during listener startup must not recreate a closed stream.
      if (workspaces.get(session) !== events) {
        throw new Error('Workspace session expired')
      }
      const address = server.address()
      if (address === null || typeof address === 'string') {
        throw new Error('Workspace event listener unavailable')
      }
      return `http://127.0.0.1:${address.port}/${events.token}${scoped ? '?scoped=1' : ''}`
    },
  }
}
