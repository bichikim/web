/* eslint-disable no-magic-numbers -- Standard HTTP statuses and the default Castline port. */
import {createReadStream} from 'node:fs'
import {readFile, stat} from 'node:fs/promises'
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from 'node:http'
import {createServer as createTlsServer} from 'node:https'
import {extname, isAbsolute, relative, resolve} from 'node:path'
import {isMainThread} from 'node:worker_threads'
import {createRoomHandler} from './server'
import {requireTlsForBind} from './transport'

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
}

const root = resolve(process.argv[2] ?? 'apps/castline/preview/dist/web')
const host = process.env.CASTLINE_HOST ?? '127.0.0.1'
const port = Number(process.env.CASTLINE_PORT ?? 4197)
const rooms = createRoomHandler(new URL(import.meta.url))

function message(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, {'content-type': 'text/plain; charset=utf-8'})
  response.end(text)
}

async function deliver(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (await rooms(request, response)) {
    return
  }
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
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    message(response, 404, '파일을 찾을 수 없습니다.')
    return
  }
  const cache = local.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  response.writeHead(200, {
    'cache-control': cache,
    'content-length': info.size,
    'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
  })
  if (request.method === 'HEAD') {
    response.end()
  } else {
    createReadStream(file)
      .on('error', () => response.destroy())
      .pipe(response)
  }
}

if (isMainThread) {
  const certFile = process.env.CASTLINE_TLS_CERT
  const keyFile = process.env.CASTLINE_TLS_KEY
  if (Boolean(certFile) !== Boolean(keyFile)) {
    throw new Error('CASTLINE_TLS_CERT와 CASTLINE_TLS_KEY를 함께 설정하세요.')
  }
  const secure = Boolean(certFile && keyFile)
  requireTlsForBind(host, secure)

  const listener: RequestListener = (request, response) => {
    deliver(request, response).catch((error: unknown) => {
      console.error(error)
      if (response.headersSent) {
        response.destroy()
      } else {
        message(response, 500, 'Castline 서버에서 요청을 처리할 수 없습니다.')
      }
    })
  }
  const server =
    certFile && keyFile
      ? createTlsServer({cert: await readFile(certFile), key: await readFile(keyFile)}, listener)
      : createServer(listener)
  const address = host.includes(':') ? `[${host}]` : host
  const scheme = secure ? 'https' : 'http'
  server.listen(port, host, () => console.log(`Castline · ${scheme}://${address}:${port}/`))
} else {
  await import('../tactics/server-thread.ts')
}
