import type {IncomingMessage} from 'node:http'
const MAXIMUM_BYTES = 65536
export type JsonBody = {readonly ok: true; readonly data: unknown} | {readonly ok: false}
export const readJson = async (
  request: IncomingMessage,
  maximum = MAXIMUM_BYTES,
): Promise<JsonBody> => {
  if (!/^application\/json(?:;|$)/iu.test(request.headers['content-type'] ?? '')) {
    request.resume()
    return {ok: false}
  }
  let bytes = 0
  const chunks: Buffer[] = []
  try {
    for await (const chunk of request.iterator({destroyOnReturn: false})) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      bytes += buffer.length
      if (bytes > maximum) {
        request.resume()
        return {ok: false}
      }
      chunks.push(buffer)
    }
    return {data: JSON.parse(Buffer.concat(chunks).toString('utf8')), ok: true}
  } catch {
    return {ok: false}
  }
}
