import {withAbort} from './internal/with-abort'
import {parseDocument, type ParseDocumentResult, parseDocumentValue} from './parse-document'
import {decodeFile} from './poffo-file/decode-file'
import {isPoffoFile, POFFO_MIME_TYPE, POFFO_SIGNATURE_BYTES} from './poffo-file/header'
import {parseDocumentStream} from './parse-document-stream'
import {markPreparedPuppetDocument} from './internal/prepared-document'
import {PUPPET_DOCUMENT_FORMAT} from './document'
import type {PoffoDecodeLimits} from './poffo-file/types'
import {texturesFit} from './internal/textures-fit'
import {soundsFit} from './internal/sounds-fit'
import {masksFit} from './internal/masks-fit'

export interface ParseDocumentBlobOptions {
  /** JSON or native .poffo file content; large JSON files are parsed as streams. */
  readonly source: Blob
  /** Cancels validation and pending waits. Native reads may finish after the wait is cancelled. */
  readonly signal?: AbortSignal
  /** Bounds file bytes, decoded sections and optional render resources. */
  readonly limits?: PoffoDecodeLimits | undefined
  /** Keeps packed raster textures in binary form when texture dimension limits are omitted. */
  readonly binaryTextures?: boolean
}

const TEXT_LIMIT = 16_777_216

const parseNativeDocument = async ({
  binaryTextures,
  limits,
  signal,
  source,
}: ParseDocumentBlobOptions): Promise<ParseDocumentResult> => {
  try {
    let runtimeSection: Blob | undefined
    const textures =
      binaryTextures === true && limits?.texture === undefined ? new Map<string, Blob>() : undefined
    const value = await decodeFile(source, {
      limits,
      onRuntimeSection(section) {
        runtimeSection = section
      },
      signal,
      storeTexture: textures === undefined ? undefined : (key, bytes) => textures.set(key, bytes),
    })
    const result = parseDocumentValue(value, limits?.complexity)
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

const readDocumentBlob = async (
  options: ParseDocumentBlobOptions,
): Promise<ParseDocumentResult> => {
  const {limits, source, signal} = options
  signal?.throwIfAborted()
  if (limits !== undefined && source.size > limits.totalBytes) {
    return {error: {code: 'invalid-document'}, ok: false}
  }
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
    return parseDocument(text.replace(/^\uFEFF/u, ''), limits?.complexity)
  }
  return parseDocumentStream({complexity: limits?.complexity, signal, source: source.stream()})
}

export const parseDocumentBlob = async (
  options: ParseDocumentBlobOptions,
): Promise<ParseDocumentResult> => {
  const result = await readDocumentBlob(options)
  const {masks, sound, texture} = options.limits ?? {}
  if (!result.ok) {
    return result
  }
  if (masks !== undefined && !masksFit(result.document, masks)) {
    return {error: {code: 'invalid-mask'}, ok: false}
  }
  if (texture !== undefined && !texturesFit(result.document.parts, texture)) {
    return {error: {code: 'invalid-texture'}, ok: false}
  }
  if (sound !== undefined && !soundsFit(result.document.motions, sound)) {
    return {error: {code: 'invalid-sound'}, ok: false}
  }
  return result
}
