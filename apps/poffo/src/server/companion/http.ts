export const HTTP = {
  BAD_REQUEST: 400,
  CONFLICT: 409,
  FORBIDDEN: 403,
  NO_CONTENT: 204,
  NOT_FOUND: 404,
  OK: 200,
  SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  TOO_MANY_REQUESTS: 429,
  UNAUTHORIZED: 401,
} as const

export const json = (body: Record<string, unknown> | null, status: number = HTTP.OK): Response => {
  const headers = {'Cache-Control': 'no-store'}
  return body === null
    ? new Response(null, {headers, status})
    : Response.json(body, {headers, status})
}

type JsonBody = Request | Response

export const readJson = async (message: JsonBody, limit: number): Promise<unknown> => {
  if (message.body === null || Number(message.headers.get('Content-Length')) > limit) {
    await message.body?.cancel()
    return undefined
  }
  const reader = message.body.getReader()
  const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: false})
  let size = 0
  let text = ''
  try {
    // oxlint-disable no-await-in-loop -- Each chunk must be checked before reading more.
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) {
        return JSON.parse(text + decoder.decode()) as unknown
      }
      size += chunk.value.byteLength
      if (size > limit) {
        await reader.cancel()
        return undefined
      }
      text += decoder.decode(chunk.value, {stream: true})
    }
    // oxlint-enable no-await-in-loop
  } catch {
    await reader.cancel().catch(() => undefined)
    return undefined
  } finally {
    reader.releaseLock()
  }
}
