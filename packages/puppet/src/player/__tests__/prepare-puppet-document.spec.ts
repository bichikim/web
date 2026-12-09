/** @vitest-environment jsdom */

import {afterEach, beforeEach, describe, expect, it, test, vi} from 'vitest'

import {
  createDemoDocument,
  parseDocument,
  type ParseDocumentResult,
  preparePuppetDocument,
  serializeDocument,
} from '..'
import {compactDocumentTextures} from '../texture-assets'
import {markPreparedPuppetDocument, preparedTexture} from '../internal/prepared-document'

class MockWorker extends EventTarget {
  public static instances: MockWorker[] = []
  public static postError: unknown

  public readonly postMessage = vi.fn(() => {
    if (MockWorker.postError !== undefined) {
      throw MockWorker.postError
    }
  })

  public readonly terminate = vi.fn()

  public constructor() {
    super()
    MockWorker.instances.push(this)
  }

  public emitError(error: Error) {
    this.dispatchEvent(new ErrorEvent('error', {error}))
  }

  public emitMessage(data: ParseDocumentResult) {
    this.dispatchEvent(new MessageEvent('message', {data}))
  }

  public emitMessageError(data: unknown) {
    this.dispatchEvent(new MessageEvent('messageerror', {data}))
  }
}

class MockSharedWorker extends EventTarget {
  public static instances: MockSharedWorker[] = []
  public readonly port = Object.assign(new EventTarget(), {
    close: vi.fn(),
    postMessage: vi.fn(),
    start: vi.fn(),
  })

  public constructor(
    _url: string,
    readonly options: WorkerOptions,
  ) {
    super()
    MockSharedWorker.instances.push(this)
  }
}

const getWorker = () => {
  const worker = MockWorker.instances[0]

  expect(worker).toBeDefined()

  if (worker === undefined) {
    throw new Error('Expected preparePuppetDocument to create a Worker')
  }

  return worker
}

beforeEach(() => {
  MockWorker.instances = []
  MockWorker.postError = undefined
  MockSharedWorker.instances = []
  vi.stubGlobal('Worker', MockWorker)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('preparePuppetDocument', () => {
  test('should send file content to the Worker without reading its full text', async () => {
    const source = new Blob(['{}'], {type: 'application/json'})
    const limits = {sectionBytes: 10, totalBytes: 20}
    const promise = preparePuppetDocument({limits, source})
    const worker = getWorker()
    expect(worker.postMessage).toHaveBeenCalledWith({limits, source, type: 'blob'})
    const result: ParseDocumentResult = {error: {code: 'invalid-document'}, ok: false}
    worker.emitMessage(result)
    expect(await promise).toEqual(result)
    expect(worker.terminate).toHaveBeenCalledOnce()
  })

  test('should reject a reported file read failure and release its Worker', async () => {
    const promise = preparePuppetDocument({source: new Blob(['{}'])})
    const worker = getWorker()
    worker.dispatchEvent(
      new MessageEvent('message', {
        data: {error: {message: 'disk read failed'}, type: 'error'},
      }),
    )
    await expect(promise).rejects.toThrow('could not read the source')
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
  it('should resolve the prepared result from the Worker', async () => {
    const result: ParseDocumentResult = {error: {code: 'invalid-document'}, ok: false}
    const promise = preparePuppetDocument({source: '{}'})
    const worker = getWorker()

    expect(worker.postMessage).toHaveBeenCalledWith({source: '{}', type: 'source'})
    worker.emitMessage(result)

    expect(await promise).toEqual(result)
    expect(worker.terminate).toHaveBeenCalledOnce()
  })

  it('should send document objects to the Worker without serializing them', async () => {
    const document = createDemoDocument()
    const promise = preparePuppetDocument({document})
    const worker = getWorker()
    const result: ParseDocumentResult = {error: {code: 'invalid-document'}, ok: false}

    expect(worker.postMessage).toHaveBeenCalledWith({document, type: 'document'})
    worker.emitMessage(result)

    expect(await promise).toEqual(result)
  })

  it('should reuse a document that was already prepared', async () => {
    const result = parseDocument(serializeDocument(createDemoDocument()))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }

    await expect(preparePuppetDocument({document: result.document})).resolves.toEqual(result)
    expect(MockWorker.instances).toHaveLength(0)
  })

  it('should expand shared texture assets returned by the validation Worker', async () => {
    const demo = createDemoDocument()
    const document = {
      ...demo,
      parts: demo.parts.map((part) => ({...part, texture: demo.parts[0]!.texture})),
    }
    const promise = preparePuppetDocument({source: serializeDocument(document)})
    getWorker().dispatchEvent(
      new MessageEvent('message', {data: {document: compactDocumentTextures(document), ok: true}}),
    )
    expect(await promise).toEqual({document, ok: true})
  })

  test('should retain verified texture blobs with the prepared document', async () => {
    const source = new Blob(['packed file'])
    const promise = preparePuppetDocument({binaryTextures: true, source})
    const worker = getWorker()
    const demo = createDemoDocument()
    const key = 'packed-texture'
    const blob = new Blob([Uint8Array.of(0, 1, 2)], {type: 'image/webp'})
    const document = {
      ...demo,
      parts: demo.parts.map((part) => ({...part, texture: {...part.texture, src: key}})),
    }
    expect(worker.postMessage).toHaveBeenCalledWith({binaryTextures: true, source, type: 'blob'})
    worker.dispatchEvent(
      new MessageEvent('message', {
        data: {
          document: compactDocumentTextures(document),
          ok: true,
          textures: new Map([[key, blob]]),
        },
      }),
    )
    const result = await promise
    expect(result.ok && preparedTexture(result.document, key)).toBe(blob)
  })

  test('should keep another window waiting after a shared preparation is cancelled', async () => {
    vi.stubGlobal('SharedWorker', MockSharedWorker)
    const source = new Blob(['packed file'])
    const controller = new AbortController()
    const cancelled = preparePuppetDocument({
      sharedSourceKey: 'asset',
      signal: controller.signal,
      source,
    })
    const active = preparePuppetDocument({sharedSourceKey: 'asset', source})
    const [first, second] = MockSharedWorker.instances
    expect(first?.options.name).toBe(second?.options.name)
    expect(first?.port.postMessage).toHaveBeenCalledOnce()
    expect(second?.port.postMessage).toHaveBeenCalledOnce()
    controller.abort(new Error('window closed'))
    await expect(cancelled).rejects.toThrow('window closed')
    expect(first?.port.close).toHaveBeenCalledOnce()
    expect(second?.port.close).not.toHaveBeenCalled()
    const result = {error: {code: 'invalid-document'}, ok: false}
    second?.port.dispatchEvent(new MessageEvent('message', {data: result}))
    await expect(active).resolves.toEqual(result)
    expect(second?.port.close).toHaveBeenCalledOnce()
    expect(MockWorker.instances).toHaveLength(0)
  })

  test('should retry with a dedicated Worker if the browser refuses the shared Worker', async () => {
    vi.stubGlobal('SharedWorker', MockSharedWorker)
    const promise = preparePuppetDocument({sharedSourceKey: 'asset', source: '{}'})
    MockSharedWorker.instances[0]?.dispatchEvent(new ErrorEvent('error'))
    await Promise.resolve()
    const result: ParseDocumentResult = {error: {code: 'invalid-document'}, ok: false}
    getWorker().emitMessage(result)
    await expect(promise).resolves.toEqual(result)
    expect(MockSharedWorker.instances[0]?.port.close).toHaveBeenCalledOnce()
  })

  it('should prepare synchronously when Worker is unavailable', () => {
    vi.stubGlobal('Worker', undefined)

    return expect(preparePuppetDocument({source: '{}'})).resolves.toEqual({
      error: {code: 'invalid-document'},
      ok: false,
    })
  })

  it('should reject an already aborted request without creating a Worker', () => {
    const abortController = new AbortController()
    abortController.abort(new Error('cancelled'))

    const promise = preparePuppetDocument({signal: abortController.signal, source: '{}'})

    expect(MockWorker.instances).toHaveLength(0)
    return expect(promise).rejects.toThrow('cancelled')
  })

  it('should terminate the Worker when the request is aborted', () => {
    const abortController = new AbortController()
    const promise = preparePuppetDocument({signal: abortController.signal, source: '{}'})
    const worker = getWorker()

    abortController.abort(new Error('cancelled'))

    expect(worker.terminate).toHaveBeenCalledOnce()
    return expect(promise).rejects.toThrow('cancelled')
  })

  test('should ignore a late cancelled Worker result and allow a fresh validation', async () => {
    const controller = new AbortController()
    const first = preparePuppetDocument({signal: controller.signal, source: '{}'})
    const cancelled = getWorker()
    controller.abort(new Error('cancelled'))
    await expect(first).rejects.toThrow('cancelled')
    const document = markPreparedPuppetDocument(createDemoDocument())
    cancelled.emitMessage({document, ok: true})
    const second = preparePuppetDocument({source: '{}'})
    const worker = MockWorker.instances[1]!
    worker.emitMessage({document, ok: true})
    expect(await second).toEqual({document, ok: true})
    expect(cancelled.terminate).toHaveBeenCalledOnce()
    expect(worker.terminate).toHaveBeenCalledOnce()
  })

  it('should reject Worker execution errors', () => {
    const promise = preparePuppetDocument({source: '{}'})
    const worker = getWorker()

    worker.emitError(new Error('worker failed'))

    expect(worker.terminate).toHaveBeenCalledOnce()
    return expect(promise).rejects.toThrow('Puppet document validation Worker failed')
  })

  it('should reject unreadable Worker responses', () => {
    const promise = preparePuppetDocument({source: '{}'})
    const worker = getWorker()

    worker.emitMessageError('unreadable')

    expect(worker.terminate).toHaveBeenCalledOnce()
    return expect(promise).rejects.toThrow(
      'Puppet document validation Worker returned an unreadable response',
    )
  })

  it('should reject Worker request errors', () => {
    MockWorker.postError = new Error('post failed')

    return expect(preparePuppetDocument({source: '{}'})).rejects.toThrow(
      'Puppet document validation Worker request failed',
    )
  })
})
