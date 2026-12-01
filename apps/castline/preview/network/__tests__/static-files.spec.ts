// @vitest-environment node
import {createReadStream, type ReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {IncomingMessage, type ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {PassThrough, Writable} from 'node:stream'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {HostResourceBudget} from '../host-resource-budget'
import {createStaticFiles} from '../static-files'

vi.mock('node:fs', () => ({createReadStream: vi.fn()}))
vi.mock('node:fs/promises', () => ({stat: vi.fn()}))

function requestPair(caller: string, method = 'GET') {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', {value: caller})
  const request = new IncomingMessage(socket)
  request.method = method
  request.url = '/assets/arena.glb'
  const writeHead = vi.fn<(status: number) => void>()
  const destination = Object.assign(new Writable({write: (_chunk, _encoding, done) => done()}), {
    writeHead,
  })
  return {destination, request, response: destination as unknown as ServerResponse, writeHead}
}

describe('createStaticFiles', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(stat).mockResolvedValue({isFile: () => true, size: 4} as Awaited<
      ReturnType<typeof stat>
    >)
  })

  it('should destroy the source stream when the client response closes', async () => {
    const serve = createStaticFiles('/public')
    const opened = Promise.withResolvers<void>()
    const source = new PassThrough()
    vi.mocked(createReadStream).mockImplementationOnce(() => {
      opened.resolve()
      return source as unknown as ReadStream
    })
    const {destination, request, response, writeHead} = requestPair('first')
    const transfer = serve(request, response)

    await opened.promise
    expect(writeHead).toHaveBeenCalledWith(200, expect.objectContaining({'content-length': 4}))
    destination.destroy()
    await transfer
    expect(source.destroyed).toBe(true)

    const head = requestPair('first', 'HEAD')
    await serve(head.request, head.response)
    expect(head.writeHead).toHaveBeenCalledWith(200, expect.anything())
    expect(createReadStream).toHaveBeenCalledOnce()
  })

  it('should cap each caller across asset deliveries and release its slot on close', async () => {
    const serve = createStaticFiles('/public')
    const opened = Promise.withResolvers<void>()
    const sources: PassThrough[] = []
    vi.mocked(createReadStream).mockImplementation(() => {
      const source = new PassThrough()
      sources.push(source)
      if (sources.length === 8) {
        opened.resolve()
      }
      return source as unknown as ReadStream
    })
    const entries = Array.from({length: 8}, () => requestPair('first'))
    const waiting = entries.map(({request, response}) => serve(request, response))
    await opened.promise
    const limited = requestPair('first')
    await serve(limited.request, limited.response)
    expect(limited.writeHead).toHaveBeenCalledWith(503, expect.anything())
    expect(createReadStream).toHaveBeenCalledTimes(8)

    const other = requestPair('second', 'HEAD')
    await serve(other.request, other.response)
    expect(other.writeHead).toHaveBeenCalledWith(200, expect.anything())
    entries[0].destination.destroy()
    await waiting[0]
    const again = requestPair('first', 'HEAD')
    await serve(again.request, again.response)
    expect(again.writeHead).toHaveBeenCalledWith(200, expect.anything())
    for (const {destination} of entries.slice(1)) {
      destination.destroy()
    }
    await Promise.all(waiting)
    expect(sources.every((source) => source.destroyed)).toBe(true)
  })

  it('should account for the extra file handle before opening a download', async () => {
    const budget = new HostResourceBudget()
    const existing = Array.from({length: 63}, (_, index) =>
      budget.reserve(`peer-${index}`, 'download'),
    )
    expect(existing.every(Boolean)).toBe(true)
    expect(budget.reserve('stream-peer', 'connection')).toBeTypeOf('function')
    const serve = createStaticFiles('/public', budget)
    const get = requestPair('requester')
    await serve(get.request, get.response)
    expect(get.writeHead).toHaveBeenCalledWith(503, expect.anything())
    expect(stat).not.toHaveBeenCalled()

    const head = requestPair('requester', 'HEAD')
    await serve(head.request, head.response)
    expect(head.writeHead).toHaveBeenCalledWith(200, expect.anything())
    expect(createReadStream).not.toHaveBeenCalled()
  })

  it('should reject new file work at the server-wide cap', async () => {
    const serve = createStaticFiles('/public')
    const file = Promise.withResolvers<Awaited<ReturnType<typeof stat>>>()
    vi.mocked(stat).mockReturnValue(file.promise)
    const waiting = Array.from({length: 32}, (_, index) => {
      const {request, response} = requestPair(`peer-${index}`, 'HEAD')
      return serve(request, response)
    })
    const limited = requestPair('other')
    await serve(limited.request, limited.response)
    expect(limited.writeHead).toHaveBeenCalledWith(503, expect.anything())
    expect(stat).toHaveBeenCalledTimes(32)

    file.resolve({isFile: () => false} as Awaited<ReturnType<typeof stat>>)
    await Promise.all(waiting)
  })
})
