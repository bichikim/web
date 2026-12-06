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
    socket,
    writeHead,
  })
  return {
    destination,
    request,
    response: destination as unknown as ServerResponse,
    socket,
    writeHead,
  }
}

describe('createStaticFiles', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(stat).mockResolvedValue({isFile: () => true, size: 4} as Awaited<
      ReturnType<typeof stat>
    >)
  })

  it.each(['cross-site', 'same-site'])(
    'should reject a %s subresource before reserving server resources',
    async (site) => {
      const resources = new HostResourceBudget()
      const reserve = vi.spyOn(resources, 'reserve')
      const serve = createStaticFiles('/public', resources)
      const {request, response, writeHead} = requestPair('browser', 'HEAD')
      Object.assign(request.headers, {
        'sec-fetch-dest': 'image',
        'sec-fetch-mode': 'no-cors',
        'sec-fetch-site': site,
      })
      await serve(request, response)
      expect(writeHead).toHaveBeenCalledWith(403, expect.anything())
      expect(reserve).not.toHaveBeenCalled()
      expect(stat).not.toHaveBeenCalled()
    },
  )

  it('should accept a top-level navigation from another site', async () => {
    const serve = createStaticFiles('/public')
    const {request, response, writeHead} = requestPair('browser')
    request.url = '/?watch=example'
    Object.assign(request.headers, {
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'cross-site',
    })
    const source = new PassThrough()
    source.end('page')
    vi.mocked(createReadStream).mockReturnValueOnce(source as unknown as ReadStream)

    await serve(request, response)

    expect(writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'content-type': 'text/html; charset=utf-8',
        'cross-origin-resource-policy': 'same-origin',
        vary: 'Origin, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest',
      }),
    )
  })

  it('should reject an iframe navigation and preserve same-origin asset requests', async () => {
    const serve = createStaticFiles('/public')
    const iframe = requestPair('browser', 'HEAD')
    iframe.request.url = '/?watch=example'
    Object.assign(iframe.request.headers, {
      'sec-fetch-dest': 'iframe',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'cross-site',
    })
    await serve(iframe.request, iframe.response)
    expect(iframe.writeHead).toHaveBeenCalledWith(403, expect.anything())

    const asset = requestPair('browser', 'HEAD')
    asset.request.headers['sec-fetch-site'] = 'same-origin'
    await serve(asset.request, asset.response)
    expect(asset.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({'cross-origin-resource-policy': 'same-origin'}),
    )
  })

  it('should prevent another origin from framing the Castline entry document', async () => {
    const serve = createStaticFiles('/public')
    const {request, response, writeHead} = requestPair('first', 'HEAD')
    request.url = '/?watch=example'
    await serve(request, response)
    expect(writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'content-security-policy': "frame-ancestors 'self'",
        'x-frame-options': 'SAMEORIGIN',
      }),
    )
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

  it('should close stalled downloads and release the shared resource slots', async () => {
    const resources = new HostResourceBudget()
    const occupied = Array.from({length: 63}, (_, index) =>
      resources.reserve(`peer-${index}`, 'download'),
    )
    expect(occupied.every(Boolean)).toBe(true)
    const serve = createStaticFiles('/public', resources)
    const opened = Promise.withResolvers<void>()
    const source = new PassThrough()
    const window = new AbortController()
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) => (ms === 10_000 ? window.signal : new AbortController().signal))
    vi.mocked(createReadStream).mockImplementationOnce(() => {
      opened.resolve()
      return source as unknown as ReadStream
    })
    const {destination, request, response} = requestPair('first')
    try {
      const transfer = serve(request, response)
      await opened.promise
      expect(resources.reserve('second', 'connection')).toBeNull()

      window.abort()
      await transfer
      expect(destination.destroyed).toBe(true)
      expect(source.destroyed).toBe(true)
      expect(resources.reserve('second', 'download')).toBeTypeOf('function')
    } finally {
      timeout.mockRestore()
    }
  })

  it('should keep a progressing download and end its monitor on completion', async () => {
    const serve = createStaticFiles('/public')
    const opened = Promise.withResolvers<void>()
    const checked = Promise.withResolvers<void>()
    const source = new PassThrough()
    const first = new AbortController()
    const next = new AbortController()
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(new AbortController().signal)
      .mockReturnValueOnce(first.signal)
      .mockImplementationOnce(() => {
        checked.resolve()
        return next.signal
      })
    vi.mocked(createReadStream).mockImplementationOnce(() => {
      opened.resolve()
      return source as unknown as ReadStream
    })
    const {destination, request, response, socket} = requestPair('first')
    let written = 0
    Object.defineProperty(socket, 'bytesWritten', {get: () => written})
    try {
      const transfer = serve(request, response)
      await opened.promise
      written = 4
      first.abort()
      await checked.promise
      expect(destination.destroyed).toBe(false)
      source.end('data')
      await transfer
      expect(destination.writableFinished).toBe(true)
      expect(next.signal.aborted).toBe(false)
    } finally {
      timeout.mockRestore()
    }
  })

  it('should release an advancing transfer at its absolute deadline', async () => {
    const resources = new HostResourceBudget()
    const existing = Array.from({length: 63}, (_, index) =>
      resources.reserve(`peer-${index}`, 'download'),
    )
    const serve = createStaticFiles('/public', resources)
    const opened = Promise.withResolvers<void>()
    const checked = Promise.withResolvers<void>()
    const source = new PassThrough()
    const deadline = new AbortController()
    const window = new AbortController()
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(deadline.signal)
      .mockReturnValueOnce(window.signal)
      .mockImplementationOnce(() => {
        checked.resolve()
        return new AbortController().signal
      })
    vi.mocked(createReadStream).mockImplementationOnce(() => {
      opened.resolve()
      return source as unknown as ReadStream
    })
    const {destination, request, response, socket} = requestPair('first')
    let written = 0
    Object.defineProperty(socket, 'bytesWritten', {get: () => written})
    try {
      expect(existing.every(Boolean)).toBe(true)
      const transfer = serve(request, response)
      await opened.promise
      expect(timeout).toHaveBeenNthCalledWith(1, 5 * 60_000)
      written = 1
      window.abort()
      await checked.promise
      expect(destination.destroyed).toBe(false)
      expect(resources.reserve('other', 'download')).toBeNull()

      deadline.abort()
      await transfer
      expect(destination.destroyed).toBe(true)
      expect(source.destroyed).toBe(true)
      const head = requestPair('first', 'HEAD')
      await serve(head.request, head.response)
      expect(head.writeHead).toHaveBeenCalledWith(200, expect.anything())
      const release = resources.reserve('other', 'download')
      expect(release).toBeTypeOf('function')
      release?.()
    } finally {
      timeout.mockRestore()
    }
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
