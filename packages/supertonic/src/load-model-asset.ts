import manifest from '../voice-model.json'

const readRemoteWeights = async (file: (typeof manifest.files)[number]) => {
  const cache = await globalThis.caches
    ?.open(`supertonic-weights-${manifest.revision}`)
    .catch(() => undefined)
  const cached = await cache?.match(file.url).catch(() => undefined)
  if (cached !== undefined) {
    const bytes = await cached.arrayBuffer().catch(() => undefined)
    if (bytes?.byteLength === file.size) {
      return bytes
    }
    await cache?.delete(file.url).catch(() => undefined)
  }
  const response = await fetch(file.url, {cache: 'force-cache'})
  if (!response.ok) {
    throw new Error(`앱의 음성 파일을 읽지 못했어요. (${response.status})`)
  }
  const save = cache?.put(file.url, response.clone()).catch(() => undefined)
  const [bytes] = await Promise.all([response.arrayBuffer(), save])
  if (bytes.byteLength !== file.size) {
    await cache?.delete(file.url).catch(() => undefined)
    throw new Error('음성 모델 파일이 완전히 내려받아지지 않았어요.')
  }
  return bytes
}

/** Loads an asset from the pinned manifest using the host's weight source. */
export const loadModelAsset = async (
  url: string,
  modelPath?: string,
  remoteWeights?: boolean,
): Promise<ArrayBuffer> => {
  const file = manifest.files.find((entry) => entry.url === url || entry.aliases.includes(url))
  if (file === undefined) {
    throw new Error('앱에 포함되지 않은 음성 파일이에요.')
  }
  const local = new URL('/voice-assets/', globalThis.location.href)
  const weights = file.path.endsWith('.onnx')
  if (weights && remoteWeights === true) {
    return readRemoteWeights(file)
  }
  const path = new URL(file.path, weights ? (modelPath ?? local) : local).href
  const response = await fetch(path, {cache: 'no-store'})
  if (!response.ok) {
    throw new Error(`앱의 음성 파일을 읽지 못했어요. (${response.status})`)
  }
  return response.arrayBuffer()
}
