// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {expect, it, vi} from 'vitest'
import {roomPlugin} from '../room-plugin'

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void

it('should forward an unexpected handler error to the Vite error middleware', async () => {
  const entry = new URL('../../tactics/server-thread.ts', import.meta.url)
  const plugin = roomPlugin(entry)
  const use = vi.fn<(middleware: Middleware) => void>()
  if (typeof plugin.configureServer !== 'function') {
    throw new Error('Expected a Vite configureServer hook.')
  }
  Reflect.apply(plugin.configureServer, null, [{config: {server: {}}, middlewares: {use}}])
  const [[middleware]] = use.mock.calls
  const request = new IncomingMessage(new Socket())
  request.url = '/ordinary'
  const response = new ServerResponse(request)
  const handled = Promise.withResolvers<unknown>()
  const reason = new Error('Unexpected request processing failure')
  const parser = vi.spyOn(URL, 'parse').mockImplementationOnce(() => {
    throw reason
  })
  try {
    middleware(request, response, handled.resolve)
    await expect(handled.promise).resolves.toBe(reason)
  } finally {
    parser.mockRestore()
  }
})
