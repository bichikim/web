import type {WorkspaceScanTool} from './read-workspace-stream'
import type {ViewerPort} from './types'

interface PendingScanRequest {
  readonly discard: () => void
  readonly send: () => Promise<void>
}

/** Orders stream registration and keeps at most the latest unsent scope for one session. */
export const createScanRequests = (
  tool: WorkspaceScanTool,
  port: Pick<ViewerPort, 'call'>,
  onSend?: (mode: 'scan' | 'stop') => void,
) => {
  const replaced = new DOMException('Scan request was replaced', 'AbortError')
  let queued: PendingScanRequest | undefined
  let sending = false
  const discard = (): void => {
    queued?.discard()
    queued = undefined
  }
  const request = (input: Record<string, unknown>, signal?: AbortSignal) => {
    const result = Promise.withResolvers<Awaited<ReturnType<ViewerPort['call']>>>()
    const send = async (): Promise<void> => {
      sending = true
      try {
        signal?.throwIfAborted()
        onSend?.(signal === undefined ? 'stop' : 'scan')
        result.resolve(await port.call(tool, input))
      } catch (error) {
        result.reject(error)
      } finally {
        sending = false
        const next = queued
        queued = undefined
        next?.send()
      }
    }
    if (sending) {
      discard()
      queued = {discard: () => result.reject(replaced), send}
    } else {
      send()
    }
    return result.promise
  }
  return {
    discard,
    forScan: (signal: AbortSignal): Pick<ViewerPort, 'call'> => ({
      call: (...args) => (args[0] === tool ? request(args[1], signal) : port.call(...args)),
    }),
    stop: async (input: Record<string, unknown>): Promise<void> => {
      try {
        await request(input)
      } catch (error) {
        if (error !== replaced) {
          throw error
        }
      }
    },
  }
}
