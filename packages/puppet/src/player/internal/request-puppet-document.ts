import type {PreparePuppetDocumentRequest} from './prepare-puppet-document-request'
import type {PreparePuppetDocumentResponse} from './prepare-puppet-document-response'

/** Receives one Worker reply and closes only the caller's communication channel. */
export const requestPuppetDocument = (
  worker: Worker | SharedWorker,
  request: PreparePuppetDocumentRequest,
  signal?: AbortSignal,
): Promise<PreparePuppetDocumentResponse> =>
  new Promise((resolve, reject) => {
    const port = 'port' in worker ? worker.port : worker
    const dispose = () => {
      signal?.removeEventListener('abort', handleAbort)
      worker.removeEventListener('error', handleError)
      port.removeEventListener('message', handleMessage)
      port.removeEventListener('messageerror', handleMessageError)
      if ('port' in worker) {
        worker.port.close()
      } else {
        worker.terminate()
      }
    }
    const handleAbort = () => {
      dispose()
      reject(signal?.reason)
    }
    const handleError = (event: Event) => {
      dispose()
      const cause = event instanceof ErrorEvent ? event.error : undefined
      reject(new Error('Puppet document validation Worker failed', {cause}))
    }
    const handleMessage = (event: Event) => {
      if (!(event instanceof MessageEvent)) {
        handleMessageError(event)
        return
      }
      dispose()
      resolve(event.data)
    }
    const handleMessageError = (event: Event) => {
      dispose()
      reject(
        new Error('Puppet document validation Worker returned an unreadable response', {
          cause: event instanceof MessageEvent ? event.data : event,
        }),
      )
    }
    signal?.addEventListener('abort', handleAbort, {once: true})
    worker.addEventListener('error', handleError, {once: true})
    port.addEventListener('message', handleMessage, {once: true})
    port.addEventListener('messageerror', handleMessageError, {once: true})
    if ('port' in worker) {
      worker.port.start()
    }
    try {
      port.postMessage(request)
    } catch (cause) {
      dispose()
      reject(new Error('Puppet document validation Worker request failed', {cause}))
    }
  })
