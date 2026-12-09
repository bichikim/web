import {preparePuppetDocumentMessage} from './prepare-puppet-document-message'
import type {PreparePuppetDocumentRequest} from './prepare-puppet-document-request'

self.addEventListener('message', async (event: MessageEvent<PreparePuppetDocumentRequest>) => {
  self.postMessage(await preparePuppetDocumentMessage(event.data))
})
