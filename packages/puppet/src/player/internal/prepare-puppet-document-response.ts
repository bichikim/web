import type {ParseDocumentFailure} from '../parse-document'
import type {compactDocumentTextures} from '../texture-assets'

interface PrepareDocumentWireSuccess {
  readonly document: ReturnType<typeof compactDocumentTextures>
  readonly ok: true
  readonly runtimeSection?: Blob
  readonly textures?: ReadonlyMap<string, Blob>
}

interface PrepareDocumentReadFailure {
  readonly type: 'error'
  readonly error: {readonly message: string}
}

export type PreparePuppetDocumentResponse =
  | ParseDocumentFailure
  | PrepareDocumentWireSuccess
  | PrepareDocumentReadFailure
