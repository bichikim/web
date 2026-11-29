import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFile, writeFile} from 'node:fs/promises'
import {createServer, request as forwardRequest} from 'node:http'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {constants} from 'node:http2'
import {getLoopbackPort, getOriginPath} from '../../validation/runtime/proxy-target.mjs'

/** Observes real commands through an isolated CLI host; authorization headers are never recorded. */
export const traceNativeSave = async ({executable, workspace, output}) => {
  const child = spawn(executable, ['start', '--cli', '--parent-stdio', '--workspace', workspace], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stderr.resume()
  const lines = createInterface({input: child.stdout})
  const STARTUP_LIMIT = 30_000
  const signal = AbortSignal.timeout(STARTUP_LIMIT)
  const ready = new Promise((resolve, reject) => {
    lines.on('line', (line) => {
      const message = JSON.parse(line)
      if (message.ready === true) {
        resolve(message)
      }
    })
    child.once('error', reject)
    child.once('exit', (code) => reject(new Error(`Trace host exited: ${code}`)))
    signal.addEventListener('abort', () => reject(signal.reason), {once: true})
  })
  const descriptor = join(workspace, '.poffo/connection.json')
  const {original, port, upstream} = await ready
    .then(async (host) => {
      lines.close()
      const original = await readFile(descriptor, 'utf8')
      const upstream = JSON.parse(original)
      assert.equal(upstream.sessionId, host.sessionId)
      assert.equal(upstream.url, host.url)
      return {original, port: getLoopbackPort(host.url), upstream}
    })
    .catch((error) => {
      child.stdin.end()
      child.kill()
      throw error
    })
  const records = []
  let stream
  let lastStreamData
  let writes = Promise.resolve()
  const record = (event) => {
    records.push({at: new Date().toISOString(), ...event})
    writes = writes.then(() =>
      writeFile(join(output, 'save-trace.json'), JSON.stringify(records, null, 2)),
    )
  }
  const proxy = createServer((request, response) => {
    const requestPath = getOriginPath(request.url)
    if (requestPath === undefined) {
      response.writeHead(constants.HTTP_STATUS_BAD_REQUEST).end()
      return
    }
    const [pathname] = requestPath.split('?', 1)
    const started = Date.now()
    const target = forwardRequest({
      headers: {...request.headers, host: `127.0.0.1:${port}`},
      hostname: '127.0.0.1',
      method: request.method,
      path: requestPath,
      port,
    })
    let size = 0
    let command
    const chunks = []
    const TRACE_LIMIT = 4096
    request.on('data', (chunk) => {
      size += chunk.length
      if (size <= TRACE_LIMIT) {
        chunks.push(chunk)
      }
    })
    request.on('end', () => {
      if (request.method === 'POST' && pathname === '/api/command' && size <= TRACE_LIMIT) {
        command = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        record({operation: command.operation, phase: 'request'})
      }
    })
    target.on('response', (incoming) => {
      response.writeHead(incoming.statusCode, incoming.headers)
      if (pathname === '/api/events') {
        stream = response
        incoming.on('data', () => {
          lastStreamData = Date.now()
        })
      }
      if (command?.operation === 'document.saved') {
        const replies = []
        incoming.on('data', (chunk) => replies.push(chunk))
        incoming.on('end', () => {
          const result = JSON.parse(Buffer.concat(replies).toString('utf8'))
          record({
            error: result.error,
            ok: result.ok,
            operation: command.operation,
            phase: 'response',
            status: incoming.statusCode,
          })
        })
      }
      incoming.pipe(response)
    })
    target.on('error', (error) => {
      record({error: error.message, path: pathname})
      response.destroy(error)
    })
    response.on('close', () => {
      if (pathname === '/api/events') {
        record({
          elapsed: Date.now() - started,
          idle: Date.now() - lastStreamData,
          phase: 'stream-closed',
        })
      }
      target.destroy()
    })
    request.pipe(target)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  assert.equal(typeof proxy.address(), 'object')
  await writeFile(
    descriptor,
    JSON.stringify({...upstream, url: `http://127.0.0.1:${proxy.address().port}`}),
  )
  return {
    close: async () => {
      proxy.closeAllConnections()
      proxy.close()
      child.stdin.end()
      await writes
    },
    restore: async () => {
      const current = JSON.parse(await readFile(descriptor, 'utf8'))
      assert.equal(current.sessionId, upstream.sessionId)
      assert.equal(current.pid, upstream.pid)
      await writeFile(descriptor, original)
    },
    waitForStreamClose: async () => {
      assert.ok(stream)
      if (!stream.destroyed) {
        const IDLE_LIMIT = 75_000
        await once(stream, 'close', {signal: AbortSignal.timeout(IDLE_LIMIT)}).catch((error) => {
          if (error.name !== 'AbortError') {
            throw error
          }
          record({idle: Date.now() - lastStreamData, phase: 'stream-remained-open'})
        })
      }
    },
  }
}
