import {
  createOpfsPartialDownloadStorage,
  type PartialDownloadStorage,
} from '../model-storage/resumable-fetch'

interface DownloadGgufModelOptions {
  /** Fetches the immutable model URL without interpreting range responses. */
  readonly fetcher: typeof fetch
  /** Receives the number of bytes persisted to disk, including resumed bytes. */
  readonly progress: (loaded: number) => void
  /** Length of the pinned model version in bytes. */
  readonly size: number
  /** Immutable model source. */
  readonly url: string
}

const BYTES_PER_KIBIBYTE = 1024
const SEGMENT_MEBIBYTES = 8
const SEGMENT_BYTES = SEGMENT_MEBIBYTES * BYTES_PER_KIBIBYTE * BYTES_PER_KIBIBYTE
const MAXIMUM_ATTEMPTS = 3
const PARTIAL_CONTENT = 206

const readSegment = async (
  options: DownloadGgufModelOptions,
  offset: number,
  attempt = 1,
): Promise<Uint8Array> => {
  const end = Math.min(offset + SEGMENT_BYTES, options.size) - 1
  try {
    const response = await options.fetcher(options.url, {
      headers: {Range: `bytes=${offset}-${end}`},
    })
    if (
      response.status !== PARTIAL_CONTENT ||
      response.headers.get('content-range') !== `bytes ${offset}-${end}/${options.size}`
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
    return readSegment(options, offset, attempt + 1)
  }
}

const prepareFile = async (options: DownloadGgufModelOptions, storage: PartialDownloadStorage) => {
  const saved = await storage.get(options.url)
  if (
    saved !== null &&
    saved.metadata.totalBytes === options.size &&
    saved.body.size <= options.size
  ) {
    return saved.body.size
  }
  await storage.reset({
    contentType: 'application/octet-stream',
    etag: null,
    lastModified: null,
    totalBytes: options.size,
    url: options.url,
  })
  return 0
}

/** Resumes a pinned GGUF download in bounded requests and leaves the complete file on disk. */
export const downloadGgufModel = async (
  options: DownloadGgufModelOptions,
): Promise<Blob | null> => {
  const storage = createOpfsPartialDownloadStorage()
  if (storage === null) {
    return null
  }
  let offset = await prepareFile(options, storage)
  options.progress(offset)
  // oxlint-disable no-await-in-loop -- Each range is committed in order before the next request.
  while (offset < options.size) {
    const bytes = await readSegment(options, offset)
    await storage.append(options.url, bytes)
    offset += bytes.length
    options.progress(offset)
  }
  // oxlint-enable no-await-in-loop
  const complete = await storage.get(options.url)
  if (complete?.body.size !== options.size) {
    throw new Error('The completed GGUF file could not be opened')
  }
  return complete.body
}
