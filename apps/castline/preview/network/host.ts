/* eslint-disable no-magic-numbers -- Standard HTTP statuses and the default Castline port. */
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {createServer as createTlsServer} from 'node:https'
import {resolve} from 'node:path'
import {isMainThread} from 'node:worker_threads'
import {HostResourceBudget} from './host-resource-budget'
import {limitHostRequests} from './request-admission'
import {createRoomHandler} from './server'
import {HOST_HTTP_OPTIONS, limitHostSockets, TLS_HANDSHAKE_TIMEOUT} from './socket-admission'
import {createStaticFiles} from './static-files'
import {requireTlsForBind} from './transport'

const root = resolve(process.argv[2] ?? 'apps/castline/preview/dist/web')
const host = process.env.CASTLINE_HOST ?? '127.0.0.1'
const port = Number(process.env.CASTLINE_PORT ?? 4197)
const resources = new HostResourceBudget()
const hostNames = [host, ...(process.env.CASTLINE_MCP_HOSTS?.split(',') ?? [])]
const rooms = createRoomHandler(new URL(import.meta.url), resources, {hostNames})
const staticFiles = createStaticFiles(root, resources)

if (isMainThread) {
  const certFile = process.env.CASTLINE_TLS_CERT
  const keyFile = process.env.CASTLINE_TLS_KEY
  if (Boolean(certFile) !== Boolean(keyFile)) {
    throw new Error('CASTLINE_TLS_CERT와 CASTLINE_TLS_KEY를 함께 설정하세요.')
  }
  const secure = Boolean(certFile && keyFile)
  requireTlsForBind(host, secure)

  const listener = limitHostRequests((request, response) => {
    rooms(request, response)
      .then((handled) => {
        if (!handled) {
          return staticFiles(request, response)
        }
      })
      .catch((error: unknown) => {
        console.error(error)
        if (response.headersSent) {
          response.destroy()
        } else {
          response.writeHead(500, {'content-type': 'text/plain; charset=utf-8'})
          response.end('Castline 서버에서 요청을 처리할 수 없습니다.')
        }
      })
  })
  const server =
    certFile && keyFile
      ? createTlsServer(
          {
            ...HOST_HTTP_OPTIONS,
            cert: await readFile(certFile),
            handshakeTimeout: TLS_HANDSHAKE_TIMEOUT,
            key: await readFile(keyFile),
          },
          listener,
        )
      : createServer(HOST_HTTP_OPTIONS, listener)
  limitHostSockets(server)
  const address = host.includes(':') ? `[${host}]` : host
  const scheme = secure ? 'https' : 'http'
  server.listen(port, host, () => console.log(`Castline · ${scheme}://${address}:${port}/`))
} else {
  await import('../tactics/server-thread.ts')
}
