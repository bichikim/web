import {ErrorCode, McpError} from '@modelcontextprotocol/sdk/types.js'
import {z} from 'zod'
import type {ViewerPort} from './types'
import {callViewerTool} from './call-viewer-tool'
import {workspaceUpdateSchema} from '../shared/workspace-update'

interface WorkspaceChangesOptions {
  readonly call: ViewerPort['call']
  readonly session: string
  readonly receive: Parameters<NonNullable<ViewerPort['watch']>>[1]
  readonly report: (error: unknown) => void
}

const revisionSchema = z.object({
  revision: z.number().int().nonnegative(),
  update: workspaceUpdateSchema.optional(),
})

/** Receives workspace changes through cancellable MCP waits until released by the caller. */
export const subscribeWorkspaceChanges = async (
  options: WorkspaceChangesOptions,
): Promise<() => Promise<void>> => {
  const initial = await callViewerTool({
    input: {scoped: true, session: options.session, transport: 'mcp'},
    name: 'code.watch',
    port: {call: options.call},
    schema: revisionSchema,
  })
  let {revision} = initial
  const controller = new AbortController()
  if (initial.update === undefined) {
    options.receive()
  } else {
    options.receive(initial.update)
  }
  const listen = async (): Promise<void> => {
    while (!controller.signal.aborted) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- Each request waits for the next filesystem event.
        const next = await callViewerTool({
          input: {revision, scoped: true, session: options.session},
          name: 'code.watch.next',
          port: {call: options.call},
          // Expire the app request before the host's tool deadline, then reconnect without rescanning files.
          request: {signal: controller.signal, timeout: 30_000},
          schema: revisionSchema,
        })
        if (!controller.signal.aborted && next.revision !== revision) {
          ;({revision} = next)
          if (next.update === undefined) {
            options.receive()
          } else {
            options.receive(next.update)
          }
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }
        // Reconnect only when the protocol's existing request deadline expires.
        if (!(error instanceof McpError && error.code === ErrorCode.RequestTimeout)) {
          throw error
        }
      }
    }
  }
  const listening = listen().catch(options.report)
  return async () => {
    controller.abort()
    await listening
  }
}
