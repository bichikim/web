// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {createRoomHandler} from '../server'

const workerEntry = new URL('../../tactics/server-thread.ts', import.meta.url)

function requestPair() {
  const socket = new Socket()
  Object.defineProperty(socket, 'localAddress', {value: '127.0.0.1'})
  const request = new IncomingMessage(socket)
  request.headers.host = 'localhost'
  request.url = '/ordinary'
  return {request, response: new ServerResponse(request)}
}

describe('Castline request handling', () => {
  it('should serve the local guide only for an allowed host name', async () => {
    const handle = createRoomHandler(workerEntry)
    const guide = async (host: string) => {
      const socket = new Socket()
      Object.defineProperty(socket, 'localAddress', {value: '127.0.0.1'})
      const request = new IncomingMessage(socket)
      request.method = 'GET'
      request.url = '/agent.md'
      request.headers.host = host
      const response = new ServerResponse(request)
      await handle(request, response)
      return response.statusCode
    }
    expect(await guide('unconfigured.example:4197')).toBe(403)
    expect(await guide('localhost:4197')).toBe(200)
  })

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
      request.headers.host = '[::1]'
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
})
