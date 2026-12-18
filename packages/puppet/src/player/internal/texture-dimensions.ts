/* eslint-disable no-bitwise, no-magic-numbers -- Byte offsets and bit masks follow the PNG and WebP headers. */

interface Dimensions {
  readonly width: number
  readonly height: number
}

// Read just the header bytes, without decoding the compressed payload or allocating pixels.
const readBytes = (source: string, offset: number, length: number): string => {
  const start = Math.floor(offset / 3)
  const end = Math.ceil((offset + length) / 3)
  const bytes = atob(source.slice(start * 4, end * 4))
  const skip = offset % 3
  return bytes.slice(skip, skip + length)
}

const littleEndian = (bytes: string, offset: number, size: number): number => {
  let value = 0
  for (let byte = 0; byte < size; byte += 1) {
    value += bytes.charCodeAt(offset + byte) * 256 ** byte
  }
  return value
}

const pngDimensions = (header: string): Dimensions | undefined => {
  if (header.length < 24 || !header.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR')) {
    return undefined
  }
  const bytes = Uint8Array.from(header, (byte) => byte.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  return {height: view.getUint32(20), width: view.getUint32(16)}
}

const webpFrame = (chunk: string, bytes: string): Dimensions | undefined => {
  if (chunk === 'VP8L' && bytes.length >= 5 && bytes.charCodeAt(0) === 0x2f) {
    const frame = littleEndian(bytes, 1, 4)
    return {height: ((frame >>> 14) & 0x3fff) + 1, width: (frame & 0x3fff) + 1}
  }
  if (chunk === 'VP8 ' && bytes.length >= 10 && bytes.slice(3, 6) === '\x9d\x01\x2a') {
    return {height: littleEndian(bytes, 8, 2) & 0x3fff, width: littleEndian(bytes, 6, 2) & 0x3fff}
  }
  return undefined
}

const webpDimensions = (source: string, header: string): Dimensions | undefined => {
  if (header.length < 20 || !header.startsWith('RIFF') || header.slice(8, 12) !== 'WEBP') {
    return undefined
  }
  const end = littleEndian(header, 4, 4) + 8
  const encodedLength = Math.ceil(end / 3) * 4
  if (encodedLength < source.length || encodedLength - source.length > 2) {
    return undefined
  }
  let canvas: Dimensions | undefined
  let offset = 12
  for (let count = 0; count < 32 && offset + 8 <= end; count += 1) {
    const chunk = readBytes(source, offset, 8)
    const kind = chunk.slice(0, 4)
    const length = littleEndian(chunk, 4, 4)
    const payload = offset + 8
    if (!Number.isFinite(length) || payload + length > end) {
      return undefined
    }
    if (kind === 'VP8 ' || kind === 'VP8L') {
      const frame = webpFrame(kind, readBytes(source, payload, Math.min(length, 10)))
      return canvas === undefined ||
        (frame?.width === canvas.width && frame.height === canvas.height)
        ? frame
        : undefined
    }
    if (kind === 'VP8X') {
      const flags = readBytes(source, payload, Math.min(length, 10))
      if (offset !== 12 || flags.length !== 10 || (flags.charCodeAt(0) & 0x02) !== 0) {
        return undefined
      }
      canvas = {height: littleEndian(flags, 7, 3) + 1, width: littleEndian(flags, 4, 3) + 1}
    }
    offset = payload + length + (length % 2)
  }
  return undefined
}

export const textureDimensions = (url: string): Dimensions | undefined => {
  const delimiter = url.slice(0, 'data:image/webp;base64,'.length).indexOf(',')
  if (delimiter < 0) {
    return undefined
  }
  const prefix = url.slice(0, delimiter).toLowerCase()
  if (prefix !== 'data:image/png;base64' && prefix !== 'data:image/webp;base64') {
    return undefined
  }
  try {
    const source = url.slice(delimiter + 1)
    const header = readBytes(source, 0, 24)
    return prefix === 'data:image/png;base64'
      ? pngDimensions(header)
      : webpDimensions(source, header)
  } catch {
    return undefined
  }
}
