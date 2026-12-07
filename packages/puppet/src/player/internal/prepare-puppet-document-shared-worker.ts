import {preparePuppetDocumentMessage} from './prepare-puppet-document-message'
import type {PreparePuppetDocumentRequest} from './prepare-puppet-document-request'
import type {PreparePuppetDocumentResponse} from './prepare-puppet-document-response'

// The Worker name identifies one immutable source and preparation mode.
let preparing: Promise<PreparePuppetDocumentResponse> | undefined

self.addEventListener('connect', (event) => {
  if (!(event instanceof MessageEvent)) {
    return
  }
  const [port] = event.ports
  if (port === undefined) {
    return
  }
  port.onmessage = async (message: MessageEvent<PreparePuppetDocumentRequest>) => {
    const operation = (preparing ??= preparePuppetDocumentMessage(message.data))
    const result = await operation
    if (operation === preparing) {
      preparing = undefined
    }
    port.postMessage(result)
    port.close()
  }
})
