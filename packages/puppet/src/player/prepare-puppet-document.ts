import {
  isPreparedPuppetDocument,
  markPreparedPuppetDocument,
  type PreparedPuppetDocument,
} from './internal/prepared-document'
import type {PreparePuppetDocumentRequest} from './internal/prepare-puppet-document-request'
import {expandDocumentTextureAssets} from './texture-assets'
import type {PuppetDocument} from './document'
import type {PreparePuppetDocumentResponse} from './internal/prepare-puppet-document-response'
import {requestPuppetDocument} from './internal/request-puppet-document'
// oxlint-disable-next-line import/default -- Vite returns the emitted Worker URL.
import sharedWorkerUrl from './internal/prepare-puppet-document-shared-worker.ts?sharedworker&url'
import {parseDocumentBlob} from './parse-document-blob'
import type {PoffoDecodeLimits} from './poffo-file/types'
import {
  parseDocument,
  type ParseDocumentFailure,
  type ParseDocumentResult,
  parseDocumentValue,
} from './parse-document'

export type {PreparedPuppetDocument} from './internal/prepared-document'

export interface PreparePuppetDocumentSourceOptions {
  /** Cancels validation and releases its Worker; omitted to finish validation. */
  readonly signal?: AbortSignal
  /** Bounds source file bytes and native decoded content when the source is a Blob. */
  readonly limits?: PoffoDecodeLimits | undefined
  /** JSON text or a file read in the validation Worker without expanding large files to text. */
  readonly source: string | Blob
  /** Shares preparation of the same immutable source across windows. Omitted to use a dedicated Worker. */
  readonly sharedSourceKey?: string
  /** Keeps packed .poffo textures as verified blobs when texture dimension limits are omitted. */
  readonly binaryTextures?: boolean
}

export interface PreparePuppetDocumentValueOptions {
  /** Already decoded document value to validate. */
  readonly document: unknown
  /** Cancels validation and releases its Worker; omitted to finish validation. */
  readonly signal?: AbortSignal
}

export type PreparePuppetDocumentOptions =
  | PreparePuppetDocumentSourceOptions
  | PreparePuppetDocumentValueOptions

export interface PreparePuppetDocumentSuccess {
  readonly document: PreparedPuppetDocument
  readonly ok: true
}

export type PreparePuppetDocumentResult = ParseDocumentFailure | PreparePuppetDocumentSuccess

const prepareWithoutWorker = (
  options: PreparePuppetDocumentOptions,
): PreparePuppetDocumentResult | Promise<PreparePuppetDocumentResult> => {
  if (!('source' in options)) {
    return parseDocumentValue(options.document)
  }
  return typeof options.source === 'string'
    ? parseDocument(options.source)
    : parseDocumentBlob({
        ...(options.binaryTextures === true ? {binaryTextures: true} : {}),
        limits: options.limits,
        signal: options.signal,
        source: options.source,
      })
}

const prepareRequest = (options: PreparePuppetDocumentOptions): PreparePuppetDocumentRequest =>
  'source' in options
    ? typeof options.source === 'string'
      ? {source: options.source, type: 'source'}
      : {
          ...(options.binaryTextures === true ? {binaryTextures: true} : {}),
          ...(options.limits === undefined ? {} : {limits: options.limits}),
          source: options.source,
          type: 'blob',
        }
    : {document: options.document, type: 'document'}

const prepareDedicated = async (request: PreparePuppetDocumentRequest, signal?: AbortSignal) =>
  requestPuppetDocument(
    new Worker(new URL('./internal/prepare-puppet-document-worker.ts', import.meta.url), {
      type: 'module',
    }),
    request,
    signal,
  )

const prepareInWorker = async (
  options: PreparePuppetDocumentOptions,
): Promise<PreparePuppetDocumentResponse> => {
  const request = prepareRequest(options)
  const {signal} = options
  if (
    'source' in options &&
    options.sharedSourceKey !== undefined &&
    typeof SharedWorker !== 'undefined'
  ) {
    try {
      const name = JSON.stringify([
        options.sharedSourceKey,
        options.binaryTextures === true,
        options.limits,
      ])
      return await requestPuppetDocument(
        new SharedWorker(sharedWorkerUrl, {name, type: 'module'}),
        request,
        signal,
      )
    } catch {
      signal?.throwIfAborted()
      // Embedded browsers may expose SharedWorker but forbid starting one.
    }
  }
  return prepareDedicated(request, signal)
}

export const preparePuppetDocument = async (
  options: PreparePuppetDocumentOptions,
): Promise<PreparePuppetDocumentResult> => {
  const {signal} = options

  if (signal?.aborted === true) {
    return Promise.reject(signal.reason)
  }

  if ('document' in options && isPreparedPuppetDocument(options.document)) {
    return Promise.resolve({document: options.document, ok: true})
  }

  if (typeof Worker === 'undefined') {
    return Promise.resolve(prepareWithoutWorker(options))
  }

  const result = await prepareInWorker(options)
  signal?.throwIfAborted()
  if ('type' in result) {
    throw new Error('Puppet document validation Worker could not read the source', {
      cause: result.error,
    })
  }
  return result.ok
    ? {
        document: markPreparedPuppetDocument(
          expandDocumentTextureAssets(result.document) as PuppetDocument,
          result.runtimeSection,
          result.textures,
        ),
        ok: true,
      }
    : result
}
