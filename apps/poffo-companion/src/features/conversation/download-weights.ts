/// <reference lib="webworker" />

const SEGMENT_MEBIBYTES = 8
const BYTES_PER_MEBIBYTE = 1_048_576
const SEGMENT_BYTES = SEGMENT_MEBIBYTES * BYTES_PER_MEBIBYTE
const MAXIMUM_ATTEMPTS = 3
const PARTIAL_CONTENT = 206
const HEX_RADIX = 16

const readSegment = async (
  url: string,
  size: number,
  offset: number,
  attempt = 1,
): Promise<Uint8Array<ArrayBuffer>> => {
  const end = Math.min(offset + SEGMENT_BYTES, size) - 1
  try {
    const response = await fetch(url, {headers: {Range: `bytes=${offset}-${end}`}})
    if (
      response.status !== PARTIAL_CONTENT ||
      response.headers.get('content-range') !== `bytes ${offset}-${end}/${size}`
    ) {
      await response.body?.cancel()
      throw new Error('GGUF range response did not match the pinned model')
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length !== end - offset + 1) {
      throw new Error('GGUF range response had an unexpected length')
    }
    return bytes
  } catch (cause) {
    if (attempt >= MAXIMUM_ATTEMPTS) {
      throw cause
    }
    return readSegment(url, size, offset, attempt + 1)
  }
}

const openWeights = async (url: string) => {
  const root = await navigator.storage.getDirectory()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url))
  const key = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(HEX_RADIX).padStart(2, '0'),
  ).join('')
  const name = `${key}.part`
  try {
    // Existing Companion installs used this directory in their own WebView origin.
    const previous = await root.getDirectoryHandle('pomo-model-downloads')
    return await previous.getFileHandle(name)
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') {
      throw error
    }
    const directory = await root.getDirectoryHandle('poffo-companion-models', {create: true})
    return directory.getFileHandle(name, {create: true})
  }
}

/** Resumes a pinned GGUF download and keeps its weights on disk. */
export const downloadWeights = async (
  url: string,
  size: number,
  report: (bytes: number) => void,
) => {
  const handle = await openWeights(url)
  const access = await handle.createSyncAccessHandle()
  try {
    if (access.getSize() > size) {
      access.truncate(0)
    }
    let offset = access.getSize()
    report(offset)
    while (offset < size) {
      // Each range is written and flushed before requesting the next one.
      // oxlint-disable-next-line no-await-in-loop
      const bytes = await readSegment(url, size, offset)
      let written = 0
      while (written < bytes.length) {
        const count = access.write(bytes.subarray(written), {at: offset + written})
        if (count <= 0) {
          throw new Error('GGUF file write did not make progress')
        }
        written += count
      }
      access.flush()
      offset += written
      report(offset)
    }
  } finally {
    access.close()
  }
  return handle.getFile()
}
