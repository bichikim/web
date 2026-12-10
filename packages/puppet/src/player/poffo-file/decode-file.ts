import {withAbort} from '../internal/with-abort'
import {decodeHeader, POFFO_HEADER_BYTES} from './header'
import {parseIndex} from './parse-index'
import type {PoffoAssetEntry, PoffoDecodeLimits} from './types'
import {digest, digestHex} from './digest'
import {decodeSection} from './decode-section'
import {decodeValue, type PoffoAssetValue} from './decode-value'
import {encodeAsset} from './base64'

const checkedSection = async (source: Blob, hash: string, signal?: AbortSignal): Promise<Blob> => {
  signal?.throwIfAborted()
  const actual = digestHex(await digest(source, signal))
  signal?.throwIfAborted()
  if (actual !== hash) {
    throw new SyntaxError('Poffo section checksum mismatch')
  }
  return source
}

interface DecodeFileOptions {
  readonly limits?: PoffoDecodeLimits | undefined
  /** Cancels reads and validation; omitted to finish the whole file. */
  readonly signal?: AbortSignal | undefined
  /** Receives the verified numerical runtime section; omitted when only document fields are needed. */
  readonly onRuntimeSection?: (section: Blob) => void
  /** Owns verified raster bytes by their texture key; omitted to restore exact data URLs. */
  readonly storeTexture?: ((key: string, blob: Blob) => void) | undefined
}

const decodeAssetValue = (
  asset: PoffoAssetEntry,
  bytes: Uint8Array<ArrayBuffer>,
  storeTexture: DecodeFileOptions['storeTexture'],
): PoffoAssetValue => {
  if (storeTexture === undefined) {
    return encodeAsset(asset.prefix, bytes)
  }
  const type = /^data:(?<mime>image\/(?:avif|gif|jpeg|png|webp));base64,$/iu.exec(asset.prefix)
    ?.groups?.mime
  if (type === undefined) {
    return encodeAsset(asset.prefix, bytes)
  }
  const key = `poffo-texture:${type.toLowerCase()}:${asset.sha256}`
  let encoded: string | undefined
  let stored = false
  return {
    dataUrl: () => (encoded ??= encodeAsset(asset.prefix, bytes)),
    textureKey() {
      if (!stored) {
        storeTexture(key, new Blob([bytes], {type}))
        stored = true
      }
      return key
    },
  }
}

/** Reads v1 and v2 files by content, validating offsets, checksums, lengths and value tags. */
export const decodeFile = async (
  source: Blob,
  options: DecodeFileOptions = {},
): Promise<unknown> => {
  const {limits, signal, storeTexture} = options
  signal?.throwIfAborted()
  const header = decodeHeader(
    new Uint8Array(
      await withAbort(() => source.slice(0, POFFO_HEADER_BYTES).arrayBuffer(), signal),
    ),
  )
  const indexEnd = POFFO_HEADER_BYTES + header.indexLength
  const metadataEnd = indexEnd + header.encodedLength
  const metadataBytes = header.indexLength + header.decodedLength
  if (
    limits !== undefined &&
    (header.decodedLength > limits.sectionBytes || metadataBytes > limits.totalBytes)
  ) {
    throw new SyntaxError('Poffo decoded byte budget exceeded')
  }
  if (
    metadataEnd > source.size ||
    (header.codec === 0 && header.encodedLength !== header.decodedLength)
  ) {
    throw new SyntaxError('Truncated Poffo file')
  }
  const indexBlob = await checkedSection(
    source.slice(POFFO_HEADER_BYTES, indexEnd),
    digestHex(header.indexHash),
    signal,
  )
  const index = parseIndex(await withAbort(() => indexBlob.text(), signal), header.assetCount)
  if (
    limits !== undefined &&
    (index.assets.some((asset) => asset.decodedLength > limits.sectionBytes) ||
      index.assets.reduce((length, asset) => length + asset.decodedLength, metadataBytes) >
        limits.totalBytes)
  ) {
    throw new SyntaxError('Poffo decoded byte budget exceeded')
  }
  const expectedLength = index.assets.reduce(
    (length, asset) => length + asset.encodedLength,
    metadataEnd,
  )
  if (expectedLength !== source.size) {
    throw new SyntaxError('Truncated or trailing Poffo asset bytes')
  }
  const metadataBlob = await checkedSection(
    source.slice(indexEnd, metadataEnd),
    index.metadataSha256,
    signal,
  )
  const metadata = await decodeSection({
    codec: header.codec,
    decodedLength: header.decodedLength,
    signal,
    source: metadataBlob,
  })
  const assets: PoffoAssetValue[] = []
  let offset = metadataEnd
  // One decoded asset at a time avoids retaining all raw and encoded asset buffers together.
  for (const asset of index.assets) {
    // eslint-disable-next-line no-await-in-loop
    const blob = await checkedSection(
      source.slice(offset, offset + asset.encodedLength),
      asset.sha256,
      signal,
    )
    // eslint-disable-next-line no-await-in-loop
    const bytes = await decodeSection({
      codec: asset.codec,
      decodedLength: asset.decodedLength,
      signal,
      source: blob,
    })
    signal?.throwIfAborted()
    assets.push(decodeAssetValue(asset, bytes, storeTexture))
    offset += asset.encodedLength
  }
  signal?.throwIfAborted()
  const document = decodeValue({
    assets,
    binaryTextures: storeTexture !== undefined,
    bytes: metadata,
    version: header.version,
  })
  options.onRuntimeSection?.(source.slice(0, metadataEnd))
  return document
}
