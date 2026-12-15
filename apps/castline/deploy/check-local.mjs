/* eslint-disable no-magic-numbers -- Test ports are ephemeral and unmatched routes return 404. */
import {fork, spawn} from 'node:child_process'
import {once} from 'node:events'
import {createReadStream} from 'node:fs'
import {readFile, stat} from 'node:fs/promises'
import {createServer, request as proxyRequest} from 'node:http'
import {extname, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const output = fileURLToPath(new URL('../../../.vercel/output/', import.meta.url))
const endpoint = pathToFileURL(resolve(output, 'functions/api/castline-room.func/vercel.mjs'))

if (process.argv.includes('--server')) {
  const {default: handler} = await import(endpoint)
  const server = createServer(handler)
  server.listen(0, '127.0.0.1', () => process.send(server.address().port))
} else {
  const servers = []
  const gateway = createServer()
  try {
    const ports = await Promise.all(
      [0, 1].map(async () => {
        const child = fork(fileURLToPath(import.meta.url), ['--server'], {
          env: {...process.env, VERCEL: '1'},
        })
        servers.push(child)
        const [port] = await Promise.race([
          once(child, 'message'),
          once(child, 'exit').then(([code]) => {
            throw new Error(`Castline server exited before listening (${code}).`)
          }),
        ])
        return port
      }),
    )

    const media = {
      '.css': 'text/css',
      '.glb': 'model/gltf-binary',
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript',
      '.webp': 'image/webp',
    }
    const config = JSON.parse(await readFile(resolve(output, 'config.json'), 'utf8'))
    const [
      {
        src,
        transforms: [{args}],
      },
    ] = config.routes
    const dynamic = new RegExp(src, 'u')
    let target = 0
    gateway.on('request', (request, response) => {
      const route = new URL(request.url, 'http://localhost')
      if (
        route.pathname === '/' ||
        route.pathname === '/effects.html' ||
        /^\/assets\/[\w.-]+$/u.test(route.pathname)
      ) {
        const path = route.pathname === '/' ? '/index.html' : route.pathname
        const file = resolve(output, `static${path}`)
        stat(file)
          .then((info) => {
            response.writeHead(200, {
              'content-length': info.size,
              'content-type': media[extname(path)] ?? 'application/octet-stream',
            })
            const content = createReadStream(file)
            content.on('error', () => response.destroy())
            content.pipe(response)
          })
          .catch(() => response.writeHead(404).end())
        return
      }

      if (!dynamic.test(route.pathname)) {
        response.writeHead(404).end()
        return
      }
      const {host, origin} = request.headers
      const publicOrigin = origin === `http://${host}` ? `https://${host}` : origin
      const proxy = proxyRequest(
        {
          headers: {
            ...request.headers,
            ...(publicOrigin ? {origin: publicOrigin} : {}),
            'x-forwarded-proto': 'https',
            'x-vercel-forwarded-for': request.socket.remoteAddress,
          },
          hostname: '127.0.0.1',
          method: request.method,
          path: route.pathname.replace(dynamic, args) + route.search,
          port: ports[target],
        },
        (upstream) => {
          response.writeHead(upstream.statusCode, upstream.headers)
          upstream.pipe(response)
        },
      )
      target = (target + 1) % ports.length
      response.on('close', () => proxy.destroy())
      proxy.on('error', () => response.destroy())
      request.pipe(proxy)
    })
    gateway.listen(Number(process.env.CASTLINE_TEST_PORT ?? 0), '127.0.0.1')
    await once(gateway, 'listening')
    const site = `http://127.0.0.1:${gateway.address().port}`
    if (process.argv.includes('--serve')) {
      const stopped = Promise.withResolvers()
      process.once('SIGTERM', stopped.resolve)
      process.once('SIGINT', stopped.resolve)
      await stopped.promise
    } else {
      const publicSite = site.replace('http:', 'https:')
      const smoke = spawn(
        process.execPath,
        [fileURLToPath(new URL('./check.mjs', import.meta.url)), site, publicSite],
        {stdio: 'inherit'},
      )
      const [code] = await once(smoke, 'exit')
      process.exitCode = code ?? 1
    }
  } finally {
    gateway.close()
    gateway.closeAllConnections()
    for (const server of servers) {
      server.kill()
    }
  }
}
