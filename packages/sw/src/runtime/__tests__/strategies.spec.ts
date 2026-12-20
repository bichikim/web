import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import type {CacheStore} from '../cache-store'
import {createStrategyHandlers} from '../strategies'
import type {Logger, ServiceWorkerFetchEvent} from '../types'

const createFetchEvent = (url: string) => {
  const waitUntil = vi.fn<(promise: Promise<unknown>) => void>()
  const event = {
    request: new Request(url),
    waitUntil,
  } as unknown as ServiceWorkerFetchEvent

  return {event, waitUntil}
}

const appFileUrls = new Set(['https://example.com/app.js'])

describe('createStrategyHandlers', () => {
  let cacheStore: CacheStore
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>
  let get: ReturnType<typeof vi.fn<CacheStore['get']>>
  let log: ReturnType<typeof vi.fn<Logger>>
  let put: ReturnType<typeof vi.fn<CacheStore['put']>>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    get = vi.fn<CacheStore['get']>()
    log = vi.fn<Logger>()
    put = vi.fn<CacheStore['put']>()
    put.mockResolvedValue(undefined)
    cacheStore = {get, put}
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should cache a successful network-first response', async () => {
    const networkResponse = new Response('network')
    const {event} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockResolvedValue(networkResponse)

    const response = await handlers['network-first'](event, 'script')

    expect(response).toBe(networkResponse)
    expect(put).toHaveBeenCalledWith(event.request, networkResponse, 'script')
  })

  it('should return a cached response after a network-first failure', async () => {
    const cachedResponse = new Response('cached')
    const {event} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockRejectedValue(new Error('offline'))
    get.mockResolvedValue(cachedResponse)

    const response = await handlers['network-first'](event, 'script')

    expect(response).toBe(cachedResponse)
    expect(log).toHaveBeenCalledWith(
      'error',
      'Network request failed',
      expect.objectContaining({error: 'offline'}),
    )
    expect(log).toHaveBeenCalledWith('info', 'Served from cache after network error', {
      url: event.request.url,
    })
  })

  it('should return a network-first response when cache persistence fails', async () => {
    const networkResponse = new Response('network')
    const {event, waitUntil} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockResolvedValue(networkResponse)
    put.mockRejectedValue(new Error('cache unavailable'))

    await expect(handlers['network-first'](event, 'script')).resolves.toBe(networkResponse)
    await waitUntil.mock.calls[0]?.[0]

    expect(log).toHaveBeenCalledWith('warn', 'Failed to cache network response', {
      error: 'cache unavailable',
      url: event.request.url,
    })
  })

  it.each([502, 503, 504])('should use a cached app bundle after HTTP %i', async (status) => {
    const {event} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})
    const cached = new Response('cached bundle')
    fetchMock.mockResolvedValue(new Response(null, {status}))
    get.mockResolvedValue(cached)

    await expect(handlers['network-first'](event, 'script')).resolves.toBe(cached)
  })

  it.each([
    {destination: 'document', path: '/app.js', status: 503},
    {destination: 'script', path: '/external-bundle.js', status: 503},
    {destination: 'script', path: '/app.js', status: 401},
    {destination: 'script', path: '/app.js', status: 403},
    {destination: 'script', path: '/app.js', status: 404},
  ] as const)(
    'should pass through HTTP $status for $destination $path',
    async ({destination, path, status}) => {
      const {event} = createFetchEvent(`https://example.com${path}`)
      const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})
      const response = new Response(null, {status})
      fetchMock.mockResolvedValue(response)
      get.mockResolvedValue(new Response('previous response'))

      await expect(handlers['network-first'](event, destination)).resolves.toBe(response)
      expect(get).not.toHaveBeenCalled()
    },
  )

  it.each(['miss', 'error'])(
    'should preserve the gateway response on cache %s',
    async (failure) => {
      const {event} = createFetchEvent('https://example.com/app.js')
      const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})
      const response = new Response('upstream unavailable', {status: 502})
      fetchMock.mockResolvedValue(response)
      if (failure === 'error') {
        get.mockRejectedValue(new Error('cache unavailable'))
      }

      await expect(handlers['network-first'](event, 'script')).resolves.toBe(response)
    },
  )

  it('should return 503 when network and cache fallback fail', async () => {
    const {event} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockRejectedValue(new Error('offline'))
    get.mockRejectedValue(new Error('cache unavailable'))

    const response = await handlers['network-first'](event, 'script')

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toMatchObject({
      error: 'Network request failed',
      url: event.request.url,
    })
    expect(log).toHaveBeenCalledWith('error', 'Cache fallback also failed', {
      error: 'cache unavailable',
    })
  })

  it('should return 503 when the cache has no fallback response', async () => {
    const {event} = createFetchEvent('https://example.com/app.js')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockRejectedValue(new Error('offline'))
    get.mockResolvedValue(undefined)

    const response = await handlers['network-first'](event, 'script')

    expect(response.status).toBe(503)
    expect(log).not.toHaveBeenCalledWith('error', 'Cache fallback also failed', expect.anything())
  })

  it('should return a cache-first hit without fetching', async () => {
    const cachedResponse = new Response('cached')
    const {event} = createFetchEvent('https://example.com/image.png')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    get.mockResolvedValue(cachedResponse)

    const response = await handlers['cache-first'](event, 'image')

    expect(response).toBe(cachedResponse)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['cache-first', 'stale-while-revalidate'] as const)(
    'should return an uncached 503 when the network fails on a %s cache miss',
    async (strategy) => {
      const {event} = createFetchEvent('https://example.com/cover.png')
      const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})
      fetchMock.mockRejectedValue(new Error('offline'))

      const response = await handlers[strategy](event, 'image')

      expect(response.status).toBe(503)
      expect(response.headers.get('Cache-Control')).toContain('no-store')
      await expect(response.json()).resolves.toMatchObject({
        error: 'Network request failed',
        url: event.request.url,
      })
      expect(put).not.toHaveBeenCalled()
    },
  )

  it('should fetch and cache a cache-first miss', async () => {
    const networkResponse = new Response('network')
    const {event} = createFetchEvent('https://example.com/image.png')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    get.mockResolvedValue(undefined)
    fetchMock.mockResolvedValue(networkResponse)

    const response = await handlers['cache-first'](event, 'image')

    expect(response).toBe(networkResponse)
    expect(put).toHaveBeenCalledWith(event.request, networkResponse, 'image')
  })

  it('should return a cache-first network response when cache persistence fails', async () => {
    const networkResponse = new Response('network')
    const {event, waitUntil} = createFetchEvent('https://example.com/image.png')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    get.mockResolvedValue(undefined)
    fetchMock.mockResolvedValue(networkResponse)
    put.mockRejectedValue(new Error('quota exceeded'))

    await expect(handlers['cache-first'](event, 'image')).resolves.toBe(networkResponse)
    await waitUntil.mock.calls[0]?.[0]

    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('should keep a stale-while-revalidate refresh alive', async () => {
    const cachedResponse = new Response('cached')
    const networkResponse = new Response('network')
    const {event, waitUntil} = createFetchEvent('https://example.com/image.png')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    get.mockResolvedValue(cachedResponse)
    fetchMock.mockResolvedValue(networkResponse)

    const response = await handlers['stale-while-revalidate'](event, 'image')

    expect(response).toBe(cachedResponse)
    expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise))

    const refreshPromise = waitUntil.mock.calls[0]?.[0]

    await refreshPromise
    expect(put).toHaveBeenCalledWith(event.request, networkResponse, 'image')
  })

  it('should retry stale-while-revalidate when the initial request fails without cache', async () => {
    const retryResponse = new Response('retry')
    const {event} = createFetchEvent('https://example.com/image.png')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    get.mockResolvedValue(undefined)
    fetchMock.mockRejectedValueOnce('offline').mockResolvedValueOnce(retryResponse)

    const response = await handlers['stale-while-revalidate'](event, 'image')

    expect(response).toBe(retryResponse)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(log).toHaveBeenCalledWith(
      'warn',
      'Background refresh failed',
      expect.objectContaining({error: 'offline'}),
    )
  })

  it('should delegate network-only requests directly to fetch', async () => {
    const networkResponse = new Response('network')
    const {event} = createFetchEvent('https://example.com/data.json')
    const handlers = createStrategyHandlers({appFileUrls, cacheStore, log})

    fetchMock.mockResolvedValue(networkResponse)

    await expect(handlers['network-only'](event)).resolves.toBe(networkResponse)
    expect(fetchMock).toHaveBeenCalledWith(event.request)
  })
})
