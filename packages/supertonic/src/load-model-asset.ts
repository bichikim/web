import manifest from '../voice-model.json'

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
  const remote = weights && remoteWeights === true
  const path = remote ? file.url : new URL(file.path, weights ? (modelPath ?? local) : local).href
  const response = await fetch(path, {cache: remote ? 'force-cache' : 'no-store'})
  if (!response.ok) {
    throw new Error(`앱의 음성 파일을 읽지 못했어요. (${response.status})`)
  }
  return response.arrayBuffer()
}
