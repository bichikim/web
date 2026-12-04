import {addAbortListener} from 'node:events'
import {
  allWorkspaceChanges,
  type WorkspaceChange,
  type WorkspaceUpdate,
} from '../shared/workspace-update'

const MAX_WAIT_MS = 20_000
const MAX_CHANGES = 64

interface WorkspaceRevision {
  revision: number
  readonly listeners: Set<(revision: number | null) => void>
  readonly changes: WorkspaceChange[]
}

interface WorkspaceNotifications {
  readonly changed: (session: string, change?: WorkspaceChange) => void
  readonly close: (session: string) => void
  readonly subscribe: (session: string, receive: (revision: number) => void) => () => void
  readonly update: (session: string, since: number) => WorkspaceUpdate
  readonly wait: (session: string, revision: number, signal: AbortSignal) => Promise<number>
  readonly watch: (session: string) => number
}

const summarize = ({revision, changes}: WorkspaceRevision, since: number): WorkspaceUpdate => {
  if (since < revision - changes.length) {
    return {...allWorkspaceChanges, revision}
  }
  const recent = changes.slice(changes.length - Math.max(0, revision - since))
  return {
    baseline: recent.some((change) => change.baseline),
    paths: recent.some((change) => change.paths === null)
      ? null
      : [...new Set(recent.flatMap((change) => change.paths ?? []))],
    revision,
    status: recent.some((change) => change.status),
    tree: recent.some((change) => change.tree),
  }
}

/** Retains revisions and finishes waits on changes, cancellation, closure or an idle deadline. */
export const createWorkspaceNotifications = (): WorkspaceNotifications => {
  const workspaces = new Map<string, WorkspaceRevision>()
  return {
    changed: (session, change = allWorkspaceChanges): void => {
      const current = workspaces.get(session)
      if (current !== undefined) {
        current.revision += 1
        current.changes.push(change)
        if (current.changes.length > MAX_CHANGES) {
          current.changes.shift()
        }
        for (const receive of current.listeners) {
          receive(current.revision)
        }
      }
    },
    close: (session: string): void => {
      const current = workspaces.get(session)
      workspaces.delete(session)
      for (const receive of current?.listeners ?? []) {
        receive(null)
      }
    },
    subscribe: (session, receive) => {
      const listeners = workspaces.get(session)?.listeners
      const listener = (revision: number | null): void => {
        if (revision !== null) {
          receive(revision)
        }
      }
      listeners?.add(listener)
      return () => {
        listeners?.delete(listener)
      }
    },
    update: (session, since) => {
      const current = workspaces.get(session)
      if (current === undefined) {
        throw new Error('Workspace session expired')
      }
      return summarize(current, since)
    },
    wait: async (session: string, revision: number, signal: AbortSignal): Promise<number> => {
      signal.throwIfAborted()
      const current = workspaces.get(session)
      if (current === undefined) {
        throw new Error('Workspace session expired')
      }
      if (current.revision !== revision) {
        return current.revision
      }
      // The app bridge may not forward client cancellation; finish before its 30-second deadline.
      const deadline = AbortSignal.timeout(MAX_WAIT_MS)
      const waiting = AbortSignal.any([signal, deadline])
      return new Promise((resolve, reject) => {
        const receive = (next: number | null): void => {
          current.listeners.delete(receive)
          cancellation[Symbol.dispose]()
          if (next === null) {
            reject(new Error('Workspace session expired'))
          } else {
            resolve(next)
          }
        }
        const cancellation = addAbortListener(waiting, () => {
          current.listeners.delete(receive)
          cancellation[Symbol.dispose]()
          if (signal.aborted) {
            reject(signal.reason)
          } else {
            resolve(current.revision)
          }
        })
        current.listeners.add(receive)
      })
    },
    watch: (session: string): number => {
      let current = workspaces.get(session)
      if (current === undefined) {
        current = {changes: [], listeners: new Set(), revision: 0}
        workspaces.set(session, current)
      }
      return current.revision
    },
  }
}
