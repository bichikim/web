import type {SemanticModelAsset} from './protocol'

const CACHE_PREFIX = 'poffo-semantic-model:'
const MODEL_DIRECTORY = 'embeddinggemma-2/'
const HEX_RADIX = 16

export const createCompactModelFetch = (
  modelPath: string,
  assets: readonly SemanticModelAsset[],
  fetchAsset: typeof fetch,
) => {
  const files = new Map(assets.map((asset) => [MODEL_DIRECTORY + asset.path, asset]))
  const cache = globalThis.caches?.open(CACHE_PREFIX + modelPath).catch(() => undefined)

  return async (path: string, init?: RequestInit): Promise<Response> => {
    const asset = files.get(path)
    if (asset === undefined) {
      return new Response(null, {status: 404})
    }
    const url = new URL(asset.path, modelPath)
    const storage = await cache
    const cached = await storage?.match(url.href)
    if (cached !== undefined) {
      return cached
    }
    const response = await fetchAsset(url, init)
    if (!response.ok) {
      return response
    }
    const downloaded = await response.blob()
    if (downloaded.size !== asset.size) {
      throw new Error('Incorrect size for the local expression model download.')
    }
    const digest = await crypto.subtle.digest('SHA-256', await downloaded.arrayBuffer())
    const checksum = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(HEX_RADIX).padStart(2, '0'),
    ).join('')
    if (checksum !== asset.sha256) {
      throw new Error('The local expression model download does not match its manifest.')
    }
    const verified = new Response(downloaded, {
      headers: {
        'Content-Length': String(asset.size),
        'Content-Type': response.headers.get('Content-Type') ?? 'application/octet-stream',
      },
    })
    if (storage !== undefined) {
      await storage.put(url.href, verified.clone()).catch((cause: unknown) => {
        console.warn('Could not keep the local expression model in cache', cause)
      })
    }
    return verified
  }
}
