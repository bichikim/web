import {withAbort} from './internal/with-abort'
import {parseDocument, type ParseDocumentResult, parseDocumentValue} from './parse-document'
import {decodeFile} from './poffo-file/decode-file'
import {isPoffoFile, POFFO_MIME_TYPE, POFFO_SIGNATURE_BYTES} from './poffo-file/header'
import {parseDocumentStream} from './parse-document-stream'
import {markPreparedPuppetDocument} from './internal/prepared-document'
import {PUPPET_DOCUMENT_FORMAT} from './document'

export interface ParseDocumentBlobOptions {
  /** JSON or native .poffo file content; large JSON files are parsed as streams. */
  readonly source: Blob
  /** Cancels validation and pending waits. Native reads may finish after the wait is cancelled. */
  readonly signal?: AbortSignal
  /** Keeps packed raster textures in their verified binary form; omitted to return data URLs. */
  readonly binaryTextures?: boolean
}

const TEXT_LIMIT = 16_777_216

const parseNativeDocument = async (
  options: ParseDocumentBlobOptions,
): Promise<ParseDocumentResult> => {
  const {source, signal, binaryTextures} = options
  try {
    let runtimeSection: Blob | undefined
    const textures = binaryTextures === true ? new Map<string, Blob>() : undefined
    const value = await decodeFile(source, {
      onRuntimeSection(section) {
        runtimeSection = section
      },
      signal,
      storeTexture: textures === undefined ? undefined : (key, bytes) => textures.set(key, bytes),
    })
    const result = parseDocumentValue(value)
    if (!result.ok) {
      return result
    }
    const supportsRuntimeSection =
      typeof value === 'object' &&
      value !== null &&
      'format' in value &&
      value.format === PUPPET_DOCUMENT_FORMAT &&
      result.document.motions.every((motion) => motion.sound === undefined)
    markPreparedPuppetDocument(
      result.document,
      supportsRuntimeSection ? runtimeSection : undefined,
      textures?.size === 0 ? undefined : textures,
    )
    return result
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof SyntaxError) {
      return {error: {code: 'invalid-document'}, ok: false}
    }
    throw error
  }
}

export const parseDocumentBlob = async (
  options: ParseDocumentBlobOptions,
): Promise<ParseDocumentResult> => {
  const {source, signal} = options
  signal?.throwIfAborted()
  const name = 'name' in source && typeof source.name === 'string' ? source.name.toLowerCase() : ''
  const knownJson = source.type === 'application/json' || name.endsWith('.json')
  const native =
    source.type === POFFO_MIME_TYPE ||
    name.endsWith('.poffo') ||
    (!knownJson &&
      isPoffoFile(
        new Uint8Array(
          await withAbort(() => source.slice(0, POFFO_SIGNATURE_BYTES).arrayBuffer(), signal),
        ),
      ))
  signal?.throwIfAborted()
  if (native) {
    return parseNativeDocument(options)
  }
  if (source.size < TEXT_LIMIT) {
    const text = await withAbort(() => source.text(), signal)
    signal?.throwIfAborted()
    return parseDocument(text.replace(/^\uFEFF/u, ''))
  }
  return parseDocumentStream({signal, source: source.stream()})
}
