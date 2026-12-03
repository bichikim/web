/* eslint-disable no-magic-numbers -- Standard HTTP statuses for static file delivery. */
import {once} from 'node:events'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {extname, isAbsolute, relative, resolve} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {HostResourceBudget} from './host-resource-budget'
import {callerNetwork, sameOriginFrameHeaders} from './transport'

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
}

const MAX_CALLER_DOWNLOADS = 8
const MAX_TOTAL_DOWNLOADS = 32
const DOWNLOAD_PROGRESS_WINDOW_MS = 10_000
const MAX_DOWNLOAD_MS = 5 * 60_000

function message(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, {'content-type': 'text/plain; charset=utf-8'})
  response.end(text)
}

async function monitorDownload(
  response: ServerResponse,
  lifetime: AbortSignal,
  stop: AbortController,
): Promise<void> {
  const {socket} = response
  let previous = socket?.bytesWritten ?? 0
  while (!lifetime.aborted) {
    const window = AbortSignal.any([lifetime, AbortSignal.timeout(DOWNLOAD_PROGRESS_WINDOW_MS)])
    // eslint-disable-next-line no-await-in-loop -- Only one progress window is active per transfer.
    await once(window, 'abort')
    if (!lifetime.aborted) {
      const written = socket?.bytesWritten ?? 0
      if (written === previous) {
        stop.abort()
      }
      previous = written
    }
  }
}

async function streamFile(file: string, response: ServerResponse): Promise<void> {
  const stop = new AbortController()
  const lifetime = AbortSignal.any([stop.signal, AbortSignal.timeout(MAX_DOWNLOAD_MS)])
  const monitoring = monitorDownload(response, lifetime, stop)
  try {
    await pipeline(createReadStream(file), response, {signal: lifetime})
  } catch (error) {
    const closed =
      error instanceof Error && 'code' in error && error.code === 'ERR_STREAM_PREMATURE_CLOSE'
    if (!closed && !lifetime.aborted) {
      throw error
    }
  } finally {
    stop.abort()
    await monitoring
  }
}

async function serveFile(
  file: string,
  isAsset: boolean,
  headOnly: boolean,
  response: ServerResponse,
): Promise<void> {
  const info = await stat(file).catch(() => null)
  if (response.destroyed) {
    return
  }
  if (!info?.isFile()) {
    message(response, 404, '파일을 찾을 수 없습니다.')
    return
  }
  const extension = extname(file)
  response.writeHead(200, {
    ...(extension === '.html' ? sameOriginFrameHeaders : {}),
    'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'content-length': info.size,
    'content-type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
  })
  if (headOnly) {
    response.end()
    return
  }
  await streamFile(file, response)
}

export function createStaticFiles(root: string, resources = new HostResourceBudget()) {
  const callers = new Map<string, number>()
  let downloads = 0

  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      message(response, 405, 'GET 또는 HEAD를 사용하세요.')
      return
    }
    const url = new URL(request.url ?? '/', 'http://castline.invalid')
    const path = decodeURIComponent(url.pathname)
    const file = resolve(root, path === '/' ? 'index.html' : `.${path}`)
    const local = relative(root, file)
    if (local.startsWith('..') || isAbsolute(local)) {
      message(response, 404, '파일을 찾을 수 없습니다.')
      return
    }
    const caller = callerNetwork(request.socket.remoteAddress)
    const occupied = callers.get(caller) ?? 0
    const headOnly = request.method === 'HEAD'
    const full = occupied >= MAX_CALLER_DOWNLOADS || downloads >= MAX_TOTAL_DOWNLOADS
    const releaseResource = full
      ? null
      : resources.reserve(caller, headOnly ? 'connection' : 'download')
    if (releaseResource === null) {
      message(response, 503, '파일 전송이 많습니다. 잠시 뒤 다시 시도하세요.')
      return
    }
    callers.set(caller, occupied + 1)
    downloads += 1
    try {
      await serveFile(file, local.startsWith('assets/'), headOnly, response)
    } finally {
      downloads -= 1
      releaseResource()
      const remaining = (callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        callers.delete(caller)
      } else {
        callers.set(caller, remaining)
      }
    }
  }
}
