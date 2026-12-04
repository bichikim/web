import {randomUUID} from 'node:crypto'
import {realpathSync, statSync} from 'node:fs'
import {resolve} from 'node:path'
import {failure, type Result, success} from '../shared/contracts'
import {createWorkspace} from './create-workspace'
import {toolResult} from './tool-result'
import {isWithin} from './file-access'
import type {WorkspaceChange} from '../shared/workspace-update'
const MAX_SESSIONS = 16

interface SessionEvents {
  workspaceRoot?: string
  onChange?: (session: string, change: WorkspaceChange) => void
  onClose?: (session: string) => void
  onOpen?: (session: string) => void
}

export const createSessions = (events: SessionEvents = {}) => {
  const sessions = new Map<string, ReturnType<typeof createWorkspace>>()
  const close = (session: string): void => {
    sessions.get(session)?.dispose()
    sessions.delete(session)
    events.onClose?.(session)
  }
  const register = (workspace: ReturnType<typeof createWorkspace>) => {
    if (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (oldest !== undefined) {
        close(oldest)
      }
    }
    const session = randomUUID()
    sessions.set(session, workspace)
    events.onOpen?.(session)
    workspace.subscribe((change) => events.onChange?.(session, change))
    return {session, workspace: workspace.root}
  }
  const connect = (path: string) => {
    try {
      if (
        events.workspaceRoot !== undefined &&
        !isWithin(events.workspaceRoot, realpathSync(path))
      ) {
        return failure('outside-workspace')
      }
      if (!statSync(path).isDirectory()) {
        return failure('not-found')
      }
      return success(register(createWorkspace(path)))
    } catch {
      return failure('read-failed')
    }
  }
  const open = (path: string, line = 1, column = 1, root?: string) => {
    try {
      const workspace = createWorkspace(events.workspaceRoot ?? root ?? resolve(path))
      const document = workspace.read(path, line, column)
      if (!document.ok) {
        workspace.dispose()
        return document
      }
      workspace.warmNavigation(document.value.location.path)
      return success({...register(workspace), document: document.value})
    } catch (error) {
      return failure(
        error instanceof Error &&
          'code' in error &&
          (error.code === 'ENOENT' || error.code === 'ENOTDIR')
          ? 'not-found'
          : 'read-failed',
      )
    }
  }
  const withSession = async <Value extends Record<string, unknown>>(
    session: string,
    operation: (
      workspace: ReturnType<typeof createWorkspace>,
    ) => Result<Value> | Promise<Result<Value>>,
  ) => {
    const workspace = sessions.get(session)
    if (workspace === undefined) {
      return toolResult(failure('session-expired'))
    }
    try {
      return toolResult(await operation(workspace))
    } catch {
      return toolResult(failure('read-failed'))
    }
  }
  const dispose = (): void => {
    for (const session of sessions.keys()) {
      close(session)
    }
  }
  return {close, connect, dispose, open, withSession}
}
