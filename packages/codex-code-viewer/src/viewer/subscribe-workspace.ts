import {streamEndpointSchema} from '../shared/contracts'
import type {ViewerPort} from './types'
import {callViewerTool} from './call-viewer-tool'
import {workspaceUpdateSchema} from '../shared/workspace-update'

interface WorkspaceSubscriptionOptions {
  readonly call: ViewerPort['call']
  readonly session: string
  readonly receive: Parameters<NonNullable<ViewerPort['watch']>>[1]
}
/** Subscribes to local workspace signals until the caller releases the subscription. */
export const subscribeWorkspace = async (
  options: WorkspaceSubscriptionOptions,
): Promise<() => Promise<void>> => {
  const result = await callViewerTool({
    input: {scoped: true, session: options.session},
    name: 'code.watch',
    port: {call: options.call},
    schema: streamEndpointSchema,
  })
  const events = new EventSource(result.url)
  let revision: number | null = null
  const handleChange = (event: MessageEvent<string>): void => {
    let input: unknown
    try {
      input = JSON.parse(event.data)
    } catch {
      return
    }
    const parsed = workspaceUpdateSchema.safeParse(input)
    if (parsed.success) {
      const {revision: next} = parsed.data
      if (next !== revision) {
        revision = next
        options.receive(parsed.data)
      }
    } else if (
      typeof input === 'number' &&
      Number.isSafeInteger(input) &&
      input >= 0 &&
      input !== revision
    ) {
      revision = input
      options.receive()
    }
  }
  events.addEventListener('message', handleChange)
  return async () => {
    events.removeEventListener('message', handleChange)
    events.close()
  }
}
