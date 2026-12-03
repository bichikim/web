// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {createRoomHandler, roomPlugin} from '../server'

const workerEntry = new URL('../../tactics/server-thread.ts', import.meta.url)

function requestPair() {
  const request = new IncomingMessage(new Socket())
  request.url = '/ordinary'
  return {request, response: new ServerResponse(request)}
}

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void

describe('Castline request handling', () => {
  it('should share the room creation limit between addresses in the same IPv6 network', async () => {
    const handle = createRoomHandler(workerEntry)
    const createRoom = async (remoteAddress: string) => {
      const socket = new Socket()
      Object.defineProperties(socket, {
        localAddress: {value: '::1'},
        remoteAddress: {value: remoteAddress},
      })
      const request = new IncomingMessage(socket)
      request.method = 'POST'
      request.url = '/api/rooms'
      request.headers['content-type'] = 'application/json'
      request.push('{}')
      request.push(null)
      const response = new ServerResponse(request)
      await handle(request, response)
      return response.statusCode
    }

    const waitingLimit = 8
    const initialRequests = Array.from({length: waitingLimit}, () => createRoom('2001:db8::1'))
    expect(await Promise.all(initialRequests)).toEqual(Array<number>(waitingLimit).fill(201))
    expect(await createRoom('2001:0DB8:0:0::2')).toBe(429)
    expect(await createRoom('2001:db8:0:1::1')).toBe(201)
  })

  it('should return a completed bad request response when the URL parser rejects a target', async () => {
    const handle = createRoomHandler(workerEntry)
    const {request, response} = requestPair()
    const parser = vi.spyOn(URL, 'parse').mockReturnValueOnce(null)
    try {
      await expect(handle(request, response)).resolves.toBe(true)
      expect(response.statusCode).toBe(400)
      expect(response.writableEnded).toBe(true)
    } finally {
      parser.mockRestore()
    }
  })

  it('should forward an unexpected handler error to the Vite error middleware', async () => {
    const plugin = roomPlugin(workerEntry)
    const use = vi.fn<(middleware: Middleware) => void>()
    if (typeof plugin.configureServer !== 'function') {
      throw new Error('Expected a Vite configureServer hook.')
    }
    Reflect.apply(plugin.configureServer, null, [{middlewares: {use}}])
    const [[middleware]] = use.mock.calls
    const {request, response} = requestPair()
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
})
