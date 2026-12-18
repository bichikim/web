import {type Accessor, createEffect, createMemo, createSignal, onCleanup} from 'solid-js'
import type {PoffoDecodeLimits, PreparedPuppetDocument} from '@winter-love/puppet/player'
import {SAMPLE_PUPPET_ID} from './constants'

export type PuppetAssetSource = string | Blob | PreparedPuppetDocument

interface UsePuppetDocumentProps {
  readonly assetId: Accessor<string | null>
  readonly load: (id: string) => Promise<PuppetAssetSource>
  readonly binaryTextures?: boolean
  readonly documentLimits?: PoffoDecodeLimits | undefined
  readonly onError: (cause: unknown) => void
  /** Desktop widgets keep verified texture bytes and share preparation where the WebView supports it. */
  readonly desktopWidget?: boolean | undefined
}
interface PreparedAsset {
  readonly document: PreparedPuppetDocument
  readonly source: PuppetAssetSource | null
}
export interface PuppetDocumentSource {
  /** Latest prepared document, retained while a replacement loads. */
  readonly document: Accessor<PreparedPuppetDocument | null>
  readonly failed: Accessor<boolean>
  readonly loading: Accessor<boolean>
  /** Whether the requested asset has finished preparation; failed replacements stay false. */
  readonly ready: Accessor<boolean>
}
const CACHE_SIZE = 2

/** Retains the current document while preparing the latest asset and reuses identical sources. */
export const usePuppetDocument = (props: UsePuppetDocumentProps): PuppetDocumentSource => {
  const asset = createMemo(props.assetId)
  const [document, setDocument] = createSignal<PreparedPuppetDocument | null>(null)
  const [status, setStatus] = createSignal<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const cache = new Map<string, PreparedAsset>()
  let current: PreparedAsset | null = null
  const commit = (id: string, value: PreparedAsset) => {
    cache.delete(id)
    cache.set(id, value)
    const oldest = cache.keys().next().value
    if (cache.size > CACHE_SIZE && oldest !== undefined) {
      cache.delete(oldest)
    }
    current = value
    setDocument(value.document)
    setStatus('ready')
  }
  createEffect(() => {
    const id = asset()
    if (id === null) {
      setStatus('idle')
      setDocument(null)
      return
    }
    const cached = cache.get(id)
    if (cached !== undefined) {
      commit(id, cached)
      return
    }
    setStatus('loading')
    const cancellation = new AbortController()
    onCleanup(() => cancellation.abort())
    const prepare = async () => {
      const {createDemoDocument, preparePuppetDocument} = await import('@winter-love/puppet/player')
      if (cancellation.signal.aborted) {
        return
      }
      const source = id === SAMPLE_PUPPET_ID ? null : await props.load(id)
      if (cancellation.signal.aborted) {
        return
      }
      if (source !== null && current?.source === source) {
        commit(id, current)
        return
      }
      if (source !== null && typeof source !== 'string' && !(source instanceof Blob)) {
        commit(id, {document: source, source})
        return
      }
      const desktopWidget = props.desktopWidget === true
      // WKWebView can stall when a SharedWorker replies with a large prepared document.
      const sharePreparation = desktopWidget && !navigator.platform.startsWith('Mac')
      const result = await preparePuppetDocument(
        source === null
          ? {document: createDemoDocument(), signal: cancellation.signal}
          : {
              ...(desktopWidget || props.binaryTextures ? {binaryTextures: true} : {}),
              ...(props.documentLimits === undefined ? {} : {limits: props.documentLimits}),
              ...(sharePreparation ? {sharedSourceKey: id} : {}),
              signal: cancellation.signal,
              source,
            },
      )
      if (cancellation.signal.aborted) {
        return
      }
      if (!result.ok) {
        throw new Error('Invalid Poffo document')
      }
      commit(id, {document: result.document, source})
    }
    prepare().catch((cause: unknown) => {
      if (!cancellation.signal.aborted) {
        setStatus('failed')
        props.onError(cause)
      }
    })
  })
  return {
    document,
    failed: () => status() === 'failed',
    loading: () => status() === 'loading',
    ready: () => status() === 'ready',
  }
}
