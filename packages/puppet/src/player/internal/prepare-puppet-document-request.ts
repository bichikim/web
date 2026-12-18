import type {PoffoDecodeLimits} from '../poffo-file/types'

interface PreparePuppetDocumentSourceRequest {
  readonly source: string
  readonly type: 'source'
}

interface PreparePuppetDocumentValueRequest {
  readonly document: unknown
  readonly type: 'document'
}

interface PreparePuppetDocumentBlobRequest {
  readonly binaryTextures?: true
  readonly limits?: PoffoDecodeLimits | undefined
  readonly source: Blob
  readonly type: 'blob'
}

export type PreparePuppetDocumentRequest =
  | PreparePuppetDocumentSourceRequest
  | PreparePuppetDocumentValueRequest
  | PreparePuppetDocumentBlobRequest
